import React, { useState } from "react";
import { Search, Filter, RefreshCw } from "lucide-react";
import { useFetch } from "../../hooks/useFetch";
import { browseProducts, getAllGenres, getAllLanguages } from "../../services/product.service";
import { addToCartAPI } from "../../services/cart.service";
import { useAuth } from "../../hooks/useAuth";
import { useCart } from "../../hooks/useCart";
import { ProductCard } from "../../components/domain/products/ProductCard";
import { ProductDetailModal } from "../../components/domain/products/ProductDetailModal";
import { Product } from "../../types/product";
import { Input } from "../../components/ui/Input";
import { Skeleton } from "../../components/ui/Skeleton";
import { Pagination } from "../../components/ui/Pagination";
import { EmptyState } from "../../components/ui/EmptyState";
import { useDispatch } from "react-redux";
import { setCartModalMessage, setOwnershipWarning } from "../../store/slices/uiSlice";
import toast from "react-hot-toast";

export const ProductsPage: React.FC = () => {
  const dispatch = useDispatch();
  const { user } = useAuth();
  const [selectedGenreId, setSelectedGenreId] = useState<number | undefined>(undefined);
  const [selectedLanguageId, setSelectedLanguageId] = useState<number | undefined>(undefined);
  const [searchText, setSearchText] = useState<string>("");
  const [page, setPage] = useState<number>(0);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  const { data: genres } = useFetch(getAllGenres, []);
  const { data: languages } = useFetch(getAllLanguages, []);

  const { data: pageData, isLoading, refetch } = useFetch(
    () =>
      browseProducts({
        genreId: selectedGenreId,
        languageId: selectedLanguageId,
        keyword: searchText.trim() || undefined,
        page,
        size: 12,
      }),
    [selectedGenreId, selectedLanguageId, searchText, page]
  );

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(0);
    refetch();
  };

  const handleAddToCart = async (product: Product) => {
    if (!user?.userId) {
      toast.error("Please login to add items to your cart");
      return;
    }

    try {
      await addToCartAPI(user.userId, product.productId, "PURCHASE", null);
      toast.success(`"${product.title}" added to cart!`);
    } catch (err: any) {
      const msg = err.message || "Failed to add to cart";
      if (msg.toLowerCase().includes("already present")) {
        dispatch(setCartModalMessage("Book is already present in your cart"));
      } else {
        toast.error(msg);
      }
    }
  };

  const handleResetFilters = () => {
    setSelectedGenreId(undefined);
    setSelectedLanguageId(undefined);
    setSearchText("");
    setPage(0);
  };

  return (
    <div className="min-h-screen bg-[#FDFCFB] dark:bg-slate-950 py-10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="font-serif text-3xl font-bold text-slate-900 dark:text-white">
              Browse Books & Media
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              Explore our complete digital catalog across languages and genres
            </p>
          </div>

          <form onSubmit={handleSearchSubmit} className="flex gap-2 w-full md:w-96">
            <Input
              placeholder="Search by title or author..."
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              leftIcon={<Search size={18} />}
            />
          </form>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
          {/* SIDEBAR FILTERS */}
          <aside className="lg:col-span-1 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl p-6 h-fit shadow-sm space-y-6">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2 font-serif font-bold text-slate-900 dark:text-white">
                <Filter size={18} className="text-amber-500" />
                <span>Filters</span>
              </div>
              <button
                onClick={handleResetFilters}
                className="text-xs text-amber-500 font-semibold hover:underline flex items-center gap-1"
              >
                <RefreshCw size={12} /> Reset
              </button>
            </div>

            {/* GENRES */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">Genres</h4>
              <div className="space-y-1 max-h-48 overflow-y-auto pr-1">
                <button
                  onClick={() => { setSelectedGenreId(undefined); setPage(0); }}
                  className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                    selectedGenreId === undefined
                      ? "bg-amber-500 text-slate-950"
                      : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  All Genres
                </button>
                {genres?.map((g) => (
                  <button
                    key={g.genreId}
                    onClick={() => { setSelectedGenreId(g.genreId); setPage(0); }}
                    className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                      selectedGenreId === g.genreId
                        ? "bg-amber-500 text-slate-950"
                        : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                    }`}
                  >
                    {g.genreName}
                  </button>
                ))}
              </div>
            </div>

            {/* LANGUAGES */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">Languages</h4>
              <div className="space-y-1">
                <button
                  onClick={() => { setSelectedLanguageId(undefined); setPage(0); }}
                  className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                    selectedLanguageId === undefined
                      ? "bg-amber-500 text-slate-950"
                      : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  All Languages
                </button>
                {languages?.map((lang) => (
                  <button
                    key={lang.languageId}
                    onClick={() => { setSelectedLanguageId(lang.languageId); setPage(0); }}
                    className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                      selectedLanguageId === lang.languageId
                        ? "bg-amber-500 text-slate-950"
                        : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                    }`}
                  >
                    {lang.languageName}
                  </button>
                ))}
              </div>
            </div>
          </aside>

          {/* MAIN PRODUCT GRID */}
          <main className="lg:col-span-3 space-y-6">
            {isLoading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <Skeleton key={n} className="h-96 w-full rounded-3xl" />
                ))}
              </div>
            ) : !pageData || pageData.content.length === 0 ? (
              <EmptyState
                title="No Books Found"
                description="We couldn't find any titles matching your selected filters or search text."
                action={
                  <button
                    onClick={handleResetFilters}
                    className="px-5 py-2.5 bg-amber-500 text-slate-950 font-bold text-sm rounded-xl"
                  >
                    Clear All Filters
                  </button>
                }
              />
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {pageData.content.map((product) => (
                    <ProductCard
                      key={product.productId}
                      product={product}
                      onAddToCart={handleAddToCart}
                      onSelect={(p) => setSelectedProduct(p)}
                    />
                  ))}
                </div>

                <Pagination
                  currentPage={page}
                  totalPages={pageData.totalPages}
                  totalElements={pageData.totalElements}
                  onPageChange={(newPage) => setPage(newPage)}
                />
              </>
            )}
          </main>
        </div>
      </div>

      <ProductDetailModal
        product={selectedProduct}
        onClose={() => setSelectedProduct(null)}
        onAddToCart={handleAddToCart}
      />
    </div>
  );
};
