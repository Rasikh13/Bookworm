# Build stage
FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build
WORKDIR /src

# Copy the whole solution so restore sees all projects
COPY . .

# Restore only the API project (brings in its project references)
RUN dotnet restore Bookworm.API/Bookworm.API.csproj

WORKDIR /src/Bookworm.API
RUN dotnet publish Bookworm.API.csproj -c Release -o /app/publish /p:UseAppHost=false

# Runtime stage
FROM mcr.microsoft.com/dotnet/aspnet:8.0 AS final
WORKDIR /app

COPY --from=build /app/publish .

ENV ASPNETCORE_URLS=http://+:8081

EXPOSE 8081

ENTRYPOINT ["dotnet", "Bookworm.API.dll"]
