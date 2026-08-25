import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { PlusCircle, ArrowLeft } from "lucide-react";
import { useFetch } from "../../hooks/useFetch";
import { createProduct, getAllSubcategories, getAllGenres, getAllLanguages } from "../../services/product.service";
import { uploadCoverImage, uploadContentFile } from "../../services/upload.service";
import { Input } from "../../components/ui/Input";
import { Button } from "../../components/ui/Button";
import { FileUpload } from "../../components/ui/FileUpload";
import { ProductRequest } from "../../types/product";
import toast from "react-hot-toast";

export const AddProductPage: React.FC = () => {
  const navigate = useNavigate();
  const [formState, setFormState] = useState<Partial<ProductRequest>>({
    subcategoryId: 1,
    title: "",
    price: 0,
    isRentable: false,
    isLibraryEligible: true,
    isAvailable: true,
    fileType: "PDF",
  });
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  const { data: subcategories } = useFetch(getAllSubcategories, []);
  const { data: genres } = useFetch(getAllGenres, []);
  const { data: languages } = useFetch(getAllLanguages, []);

  const handleCoverUpload = async (file: File) => {
    setIsUploading(true);
    try {
      const url = await uploadCoverImage(file);
      setFormState((prev) => ({ ...prev, coverImage: url }));
      toast.success("Cover image uploaded!");
    } catch (err: any) {
      toast.error("Failed to upload cover image");
    } finally {
      setIsUploading(false);
    }
  };

  const handleContentUpload = async (file: File) => {
    setIsUploading(true);
    try {
      const url = await uploadContentFile(file);
      setFormState((prev) => ({ ...prev, filePath: url }));
      toast.success("Content PDF uploaded!");
    } catch (err: any) {
      toast.error("Failed to upload content PDF");
    } finally {
      setIsUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formState.title || !formState.price) {
      toast.error("Please fill in title and price");
      return;
    }

    setIsSaving(true);
    try {
      await createProduct(formState as ProductRequest);
      toast.success("Product created successfully!");
      navigate("/admin/products");
    } catch (err: any) {
      toast.error(err.message || "Failed to create product");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-center gap-4 border-b border-slate-800 pb-4">
        <button
          onClick={() => navigate("/admin/products")}
          className="p-2 rounded-xl bg-slate-900 text-slate-400 hover:text-white"
        >
          <ArrowLeft size={20} />
        </button>
        <div>
          <h1 className="text-3xl font-serif font-bold text-white">Add New Book / Media</h1>
          <p className="text-sm text-slate-400 mt-1">Publish a new digital title to the catalog</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="bg-slate-900 border border-slate-800 rounded-3xl p-8 space-y-6">
        <Input
          label="Book Title"
          placeholder="e.g. Clean Architecture in Practice"
          value={formState.title || ""}
          onChange={(e) => setFormState({ ...formState, title: e.target.value })}
          required
        />

        <div className="grid grid-cols-2 gap-4">
          <Input
            label="Purchase Price (₹)"
            type="number"
            placeholder="499"
            value={formState.price || ""}
            onChange={(e) => setFormState({ ...formState, price: Number(e.target.value) })}
            required
          />
          <Input
            label="Page Count"
            type="number"
            placeholder="350"
            value={formState.pages || ""}
            onChange={(e) => setFormState({ ...formState, pages: Number(e.target.value) })}
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <FileUpload
            label="Cover Image File"
            accept="image/*"
            uploadedUrl={formState.coverImage}
            onFileSelect={handleCoverUpload}
            isUploading={isUploading}
          />
          <FileUpload
            label="PDF eBook Content File"
            accept="application/pdf"
            uploadedUrl={formState.filePath}
            onFileSelect={handleContentUpload}
            isUploading={isUploading}
          />
        </div>

        <Button
          type="submit"
          variant="gold"
          size="lg"
          className="w-full mt-4"
          isLoading={isSaving}
          leftIcon={<PlusCircle size={18} />}
        >
          Publish Product To Catalog
        </Button>
      </form>
    </div>
  );
};
