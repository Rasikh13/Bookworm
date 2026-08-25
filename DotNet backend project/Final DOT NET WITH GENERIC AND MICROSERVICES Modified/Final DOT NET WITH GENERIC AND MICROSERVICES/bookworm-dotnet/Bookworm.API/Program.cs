using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Bookworm.API.Common;
using Bookworm.API.Data;
using Bookworm.API.Middleware;
using Bookworm.API.Repositories.Interfaces;
using Bookworm.API.Repositories.Implementations;
using Bookworm.API.Security;
using Bookworm.API.Services.Interfaces;
using Bookworm.API.Services.Implementations;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;
using Microsoft.Extensions.FileProviders;

var builder = WebApplication.CreateBuilder(args);

// Controllers serialized to match the Java backend contract exactly:
// camelCase property names, enums as uppercase strings, LocalDateTime
// without a timezone offset.
builder.Services.AddControllers()
    .AddJsonOptions(options =>
    {
        options.JsonSerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase;
        options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter());
        options.JsonSerializerOptions.Converters.Add(new DateTimeConverter());
    });

// Validation failures return the ApiResponse envelope (success=false,
// message="Validation failed", data={ field: message }) instead of the
// default ASP.NET problem-details shape, so the React app sees `message`.
builder.Services.Configure<ApiBehaviorOptions>(options =>
{
    options.InvalidModelStateResponseFactory = context =>
    {
        var errors = context.ModelState
            .Where(kvp => kvp.Value?.Errors.Count > 0)
            .ToDictionary(
                kvp => kvp.Key.Substring(0, 1).ToLowerInvariant() + kvp.Key.Substring(1),
                kvp => kvp.Value!.Errors[0].ErrorMessage);

        var response = ApiResponse.Error("Validation failed");
        response.Data = errors;
        return new BadRequestObjectResult(response);
    };
});

builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new OpenApiInfo { Title = "Bookworm API", Version = "v1" });
    c.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Name = "Authorization",
        Type = SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "JWT",
        In = ParameterLocation.Header,
        Description = "Enter 'Bearer' followed by a space and the JWT token."
    });
    c.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        {
            new OpenApiSecurityScheme
            {
                Reference = new OpenApiReference { Type = ReferenceType.SecurityScheme, Id = "Bearer" }
            },
            Array.Empty<string>()
        }
    });
});

// EF Core + MySQL (Pomelo)
var connectionString = builder.Configuration.GetConnectionString("DefaultConnection");
builder.Services.AddDbContext<ApplicationDbContext>(options =>
    options.UseMySql(connectionString, ServerVersion.Parse("8.0.46-mysql")));

// Application services
builder.Services.AddScoped<MailService>();
builder.Services.AddScoped<IAuthService, AuthService>();
builder.Services.AddScoped<ICatalogService, CatalogService>();
builder.Services.AddScoped<IProductService, ProductService>();
builder.Services.AddScoped<PasswordResetService>();
builder.Services.AddScoped<EmailVerificationService>();
builder.Services.AddScoped<ICartService, CartService>();
builder.Services.AddScoped<IPurchaseService, PurchaseService>();
builder.Services.AddScoped<IRentService, RentService>();
builder.Services.AddScoped<IShelfService, ShelfService>();
builder.Services.AddScoped<ILibraryService, LibraryService>();
builder.Services.AddScoped<AuditService>();
builder.Services.AddScoped<UserAdminService>();
builder.Services.AddScoped<AdminTransactionService>();
builder.Services.AddScoped<IBeneficiaryService, BeneficiaryService>();
builder.Services.AddScoped<IRoyaltyService, RoyaltyService>();
builder.Services.AddSingleton<FileStorageService>();
builder.Services.AddScoped<ProductBulkImportService>();
builder.Services.AddScoped<InvoiceService>();
builder.Services.AddScoped<GoogleOAuthService>();
builder.Services.AddHttpClient<GoogleOAuthService>(client =>
{
    client.Timeout = TimeSpan.FromSeconds(15);
});
builder.Services.AddScoped<INotificationDispatcher, NotificationDispatcher>();

// Typed, short-timeout HTTP client for the notification microservice. The
// dispatcher swallows errors, so checkout still works if it is offline.
builder.Services.AddHttpClient("NotificationService", client =>
{
    client.BaseAddress = new Uri(builder.Configuration["Bookworm:NotificationServiceUrl"]
        ?? "http://localhost:8082");
    client.Timeout = TimeSpan.FromSeconds(2);
});

builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<DataSeeder>();

// AutoMapper profiles (source -> response DTO mappings).
builder.Services.AddAutoMapper(cfg => cfg.AddMaps(typeof(Program).Assembly));

// Open-generic repository and CRUD service registrations. Any service can
// inject IRepository<TEntity, TId> or IGenericCrudService<TEntity, TId>
// without a per-entity registration.
builder.Services.AddScoped(typeof(IRepository<,>), typeof(GenericRepository<,>));
builder.Services.AddScoped(typeof(IGenericCrudService<,>), typeof(GenericCrudService<,>));

// QuestPDF community license (free tier) for invoice PDF generation.
QuestPDF.Settings.License = QuestPDF.Infrastructure.LicenseType.Community;

// JWT authentication
var jwtSection = builder.Configuration.GetSection("Jwt");
builder.Services.Configure<JwtSettings>(jwtSection);
builder.Services.AddSingleton<JwtService>();

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.MapInboundClaims = false;
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ClockSkew = TimeSpan.Zero,
            ValidIssuer = jwtSection["Issuer"],
            ValidAudience = jwtSection["Audience"],
            IssuerSigningKey = new SymmetricSecurityKey(
                Encoding.UTF8.GetBytes(jwtSection["Key"] ?? ""))
        };
    });
builder.Services.AddAuthorization();

// CORS for the React dev server (Vite defaults to http://localhost:5173).
var frontendOrigins = (builder.Configuration["Bookworm:FrontendOrigin"] ?? "http://localhost:5173")
    .Split(';', StringSplitOptions.RemoveEmptyEntries);
builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowReactApp", policy =>
        policy.WithOrigins(frontendOrigins)
              .AllowAnyHeader()
              .AllowAnyMethod());
});

var app = builder.Build();

// Create the database and schema on first run (dev convenience), then seed
// reference data (roles, admin user, catalog).
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
    db.Database.EnsureCreated();
    SchemaEnsurer.EnsureNewColumns(db);

    var seeder = scope.ServiceProvider.GetRequiredService<DataSeeder>();
    await seeder.SeedAsync();
}

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI(c => c.SwaggerEndpoint("/swagger/v1/swagger.json", "Bookworm API v1"));
}

app.UseMiddleware<ExceptionHandlingMiddleware>();

app.UseCors("AllowReactApp");
app.UseAuthentication();
app.UseAuthorization();

// Serve uploaded files (covers, content) at /uploads/**.
var uploadDir = Path.Combine(app.Environment.ContentRootPath,
    builder.Configuration["Bookworm:UploadDir"] ?? "uploads");
Directory.CreateDirectory(uploadDir);
app.UseStaticFiles(new StaticFileOptions
{
    FileProvider = new PhysicalFileProvider(uploadDir),
    RequestPath = "/uploads"
});

app.MapControllers();

// Health endpoint so the API can be smoke-tested.
app.MapGet("/api/v1/health", () => ApiResponse.Ok("Bookworm API is running", new
{
    status = "UP",
    service = "bookworm-backend",
    timestamp = DateTimeOffset.UtcNow.ToString("yyyy-MM-ddTHH:mm:ss.fffZ")
}));

app.Run();
