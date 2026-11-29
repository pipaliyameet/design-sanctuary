import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useMemo, useEffect, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Image as ImageIcon,
  Upload,
  Globe,
  Star,
  Check,
  Search,
  Filter,
  Eye,
  X,
  SlidersHorizontal,
  Layers,
  Sparkles,
  Download,
  Trash2,
  Plus,
  ExternalLink,
  RefreshCw,
  FolderOpen,
  CheckCircle2,
  AlertTriangle,
  Link as LinkIcon,
  UploadCloud,
  Smartphone,
  FileImage,
  ArrowUpDown,
  MoveUp,
  MoveDown,
  Pencil,
  FolderPlus,
  Tags,
  CheckSquare,
  Square,
  HardDrive,
  Film,
  Pause,
  Play,
  RotateCcw,
} from "lucide-react";
import {
  getStudioMediaAssets,
  createStudioMedia,
  deleteStudioMediaAsset,
  bulkDeleteStudioMediaAssets,
  updateStudioMedia,
} from "@/lib/studio-admin.functions";
import { mediaService, type UploadBatchProgress, type UploadQueueFileItem } from "@/services/media.service";
import { Progress } from "@/components/ui/progress";
import {
  AppShell,
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  PageTitle,
  shortDate,
} from "@/components/app/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { DriveImage } from "@/components/site/DriveImage";
import { DriveVideoPlayer, DriveVideoThumbnail } from "@/components/site/VideoPlayer";
import { PUBLIC_DRIVE_FOLDER_URL, markPhotoDeleted, isVideoMedia } from "@/lib/google-drive-photos";
import { evictFromImageCache } from "@/lib/drive-image-loader";
import { getPaginationPages } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/studio/media/")({
  component: MediaLibraryPage,
  head: () => ({
    meta: [
      { title: "Owner Media & Drive Management — Right Angle Design Studio" },
      {
        name: "description",
        content:
          "Manage architectural photography, Google Drive sync, and instant customer website publishing.",
      },
    ],
  }),
});

const DEFAULT_FALLBACK_CATEGORIES = [
  { id: "fallback-1", name: "Living & Salon", label: "Living & Salon" },
  { id: "fallback-2", name: "Master Bedroom & Suites", label: "Master Bedroom" },
  { id: "fallback-3", name: "Dining & Show Kitchen", label: "Dining & Kitchen" },
  { id: "fallback-4", name: "Foyer & Architectural Joinery", label: "Foyer & Joinery" },
  { id: "fallback-5", name: "Courtyard & Terraces", label: "Courtyard & Terraces" },
  { id: "fallback-6", name: "Bath & Spa Sanctuary", label: "Bath & Spa" },
  { id: "fallback-7", name: "Bespoke Materials & Lighting", label: "Materials & Lighting" },
  { id: "fallback-8", name: "Videos", label: "Videos" },
];

const POPULAR_PROJECTS = [
  { id: "altamount-penthouse", title: "The Altamount Penthouse (Mumbai)" },
  { id: "alibaug-coastal-villa", title: "Alibaug Coastal Villa (Alibaug)" },
  { id: "malabar-hill-residence", title: "Malabar Hill Residence (Mumbai)" },
  { id: "kothari-pavilions", title: "Kothari Pavilions (Lonavala)" },
  { id: "oberoi-penthouse", title: "The Oberoi Sea-Facing Duplex (Worli)" },
  { id: "studio-archive", title: "Studio Archive & Material Lab" },
];

function formatStorageSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) {
    return `${gb.toFixed(gb >= 10 ? 1 : 2)} GB`;
  }
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}

export function MediaLibraryPage() {
  const queryClient = useQueryClient();

  const {
    data: media,
    isLoading,
    error,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: ["studio", "media"],
    queryFn: () => getStudioMediaAssets(),
  });

  const { data: categoriesResponse } = useQuery({
    queryKey: ["media", "categories"],
    queryFn: () => mediaService.listCategories(),
  });

  const { data: driveStatus } = useQuery({
    queryKey: ["media", "drive-status"],
    queryFn: () => mediaService.getDriveStatus(),
    staleTime: 60_000,
  });

  const driveFolderUrl = driveStatus?.rootFolderId
    ? `https://drive.google.com/drive/folders/${driveStatus.rootFolderId}`
    : PUBLIC_DRIVE_FOLDER_URL;

  const managedCategories = useMemo(() => {
    if (categoriesResponse?.categories) {
      return categoriesResponse.categories;
    }
    return DEFAULT_FALLBACK_CATEGORIES;
  }, [categoriesResponse]);

  const managedCategoryNamesSet = useMemo(() => {
    return new Set(managedCategories.map((c) => c.name.trim().toLowerCase()));
  }, [managedCategories]);

  const uncategorizedCount = useMemo(() => {
    if (media && Array.isArray(media)) {
      return media.filter((m: any) => {
        const cat = (m.category || "").trim().toLowerCase();
        return !cat || cat === "uncategorized" || !managedCategoryNamesSet.has(cat);
      }).length;
    }
    return categoriesResponse?.uncategorizedCount ?? 0;
  }, [media, managedCategoryNamesSet, categoriesResponse]);

  const [category, setCategory] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(12);

  // Modals & Multi-select state
  const [selectedAsset, setSelectedAsset] = useState<any | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [assetToDelete, setAssetToDelete] = useState<any | null>(null);
  const [selectedPhotoIds, setSelectedPhotoIds] = useState<string[]>([]);
  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = useState(false);

  // Category Management Modal state
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [editingCategoryValue, setEditingCategoryValue] = useState("");
  const [deletingCategory, setDeletingCategory] = useState<any | null>(null);

  // Upload Mode & Multiple Device Files State
  const [uploadMode, setUploadMode] = useState<"device" | "drive">("device");
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [filePreviews, setFilePreviews] = useState<string[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadProgress, setUploadProgress] = useState<UploadBatchProgress | null>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const [isUploadPaused, setIsUploadPaused] = useState(false);
  const uploadPausedRef = useRef(false);
  const cancelledIndicesRef = useRef<Set<number>>(new Set());
  const existingQueueItemsRef = useRef<UploadQueueFileItem[]>([]);

  // Add Photo Form State
  const [driveInput, setDriveInput] = useState("");
  const [photoTitle, setPhotoTitle] = useState("");
  const [photoCaption, setPhotoCaption] = useState("");
  const [photoCategory, setPhotoCategory] = useState<string>("Living & Salon");
  const [photoProject, setPhotoProject] = useState<string>(POPULAR_PROJECTS[0]?.id || "altamount-penthouse");
  const [customProjectTitle, setCustomProjectTitle] = useState("");
  const [publishToWebsite, setPublishToWebsite] = useState(true);
  const [featureOnHomepage, setFeatureOnHomepage] = useState(true);
  const [homepageOrderInput, setHomepageOrderInput] = useState(1);

  // Reset page on search or category filter change
  useEffect(() => {
    setPage(1);
  }, [category, search, limit]);

  const resetForm = () => {
    uploadAbortRef.current?.abort();
    uploadAbortRef.current = null;
    uploadPausedRef.current = false;
    setIsUploadPaused(false);
    cancelledIndicesRef.current.clear();
    existingQueueItemsRef.current = [];
    setUploadProgress(null);
    setSelectedFiles([]);
    filePreviews.forEach((url) => {
      if (url.startsWith("blob:")) URL.revokeObjectURL(url);
    });
    setFilePreviews([]);
    setDriveInput("");
    setPhotoTitle("");
    setPhotoCaption("");
    setCustomProjectTitle("");
    setHomepageOrderInput(1);
    setIsDragging(false);
  };

  const handleFilesChange = (filesList: FileList | null) => {
    if (!filesList || filesList.length === 0) return;
    const isFileVideo = (f: File) =>
      f.type.startsWith("video/") || /\.(mp4|mov|webm|m4v|3gp|mkv|avi)$/i.test(f.name);
    const filesArray = Array.from(filesList).filter(
      (f) => f.type.startsWith("image/") || isFileVideo(f),
    );

    if (filesArray.length === 0) {
      toast.error("Please select valid image or video files (JPG, PNG, WEBP, MP4, MOV, etc.).");
      return;
    }

    // Clean up previous previews
    filePreviews.forEach((url) => {
      if (url.startsWith("blob:")) URL.revokeObjectURL(url);
    });

    setSelectedFiles(filesArray);
    setUploadProgress(null);
    existingQueueItemsRef.current = [];
    cancelledIndicesRef.current.clear();
    uploadPausedRef.current = false;
    setIsUploadPaused(false);
    const newPreviews = filesArray.map((f) => URL.createObjectURL(f));
    setFilePreviews(newPreviews);

    // Auto-select Videos category if all picked files are videos
    if (filesArray.every(isFileVideo)) {
      const videosCat = managedCategories.find((c) => c.name.toLowerCase() === "videos");
      if (videosCat) {
        setPhotoCategory(videosCat.name);
      }
    }

    if (filesArray.length === 1 && !photoTitle.trim()) {
      const cleanName = filesArray[0].name
        .replace(/\.[^/.]+$/, "")
        .replace(/[-_]/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase());
      setPhotoTitle(cleanName);
    }
  };

  const handleRemoveSelectedFile = (indexToRemove: number) => {
    setSelectedFiles((prev) => prev.filter((_, idx) => idx !== indexToRemove));
    setFilePreviews((prev) => {
      const urlToRemove = prev[indexToRemove];
      if (urlToRemove && urlToRemove.startsWith("blob:")) {
        URL.revokeObjectURL(urlToRemove);
      }
      return prev.filter((_, idx) => idx !== indexToRemove);
    });
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  // Derived Google Drive Preview File ID from link or input
  const extractedDriveFileId = useMemo(() => {
    if (!driveInput) return "";
    const str = driveInput.trim();
    const match =
      str.match(/\/d\/([a-zA-Z0-9_-]+)/) ||
      str.match(/id=([a-zA-Z0-9_-]+)/) ||
      str.match(/folders\/([a-zA-Z0-9_-]+)/) ||
      str.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (match && match[1]) return match[1];
    if (!str.startsWith("http") && str.length > 10) return str;
    return "";
  }, [driveInput]);

  const previewThumbnailUrl = useMemo(() => {
    if (extractedDriveFileId) {
      return `https://drive.google.com/thumbnail?id=${extractedDriveFileId}&sz=w800`;
    }
    if (driveInput.startsWith("http")) {
      return driveInput;
    }
    return "";
  }, [extractedDriveFileId, driveInput]);

  // Mutation to Upload Device Photos to Google Drive via Direct Resumable Chunks
  const uploadDevicePhotosMutation = useMutation({
    mutationFn: async (payload: { files: File[]; metadata: any; existingItems?: UploadQueueFileItem[] }) => {
      const controller = new AbortController();
      uploadAbortRef.current = controller;
      uploadPausedRef.current = false;
      setIsUploadPaused(false);
      cancelledIndicesRef.current.clear();

      return mediaService.uploadBatchWithProgress(payload.files, payload.metadata, {
        concurrency: 2,
        signal: controller.signal,
        isPaused: () => uploadPausedRef.current,
        cancelledIndices: cancelledIndicesRef.current,
        existingItems: payload.existingItems,
        onProgress: (progress) => setUploadProgress(progress),
      });
    },
    onSuccess: (res) => {
      uploadAbortRef.current = null;
      uploadPausedRef.current = false;
      setIsUploadPaused(false);
      if (res.uploadedItems.length > 0) {
        queryClient.invalidateQueries({ queryKey: ["studio", "media"] });
        queryClient.invalidateQueries({ queryKey: ["media", "categories"] });
        queryClient.invalidateQueries({ queryKey: ["media", "drive-status"] });
        queryClient.invalidateQueries({ queryKey: ["public-gallery"] });
        queryClient.invalidateQueries({ queryKey: ["home-content"] });
        queryClient.invalidateQueries({ queryKey: ["homepage-media"] });
        queryClient.invalidateQueries({ queryKey: ["public"] });
        refetch();
      }

      if (res.cancelled) {
        toast.info(
          res.uploadedItems.length > 0
            ? `Upload stopped. ${res.uploadedItems.length} photo(s) were saved to Google Drive.`
            : "Upload cancelled.",
        );
        return;
      }

      if (res.failedItems.length > 0) {
        const failedFilesOnly = res.failedItems.map((f) => f.file);
        const failedIndices = new Set(
          res.fileItems.filter((fi) => fi.status === "failed").map((fi) => fi.index),
        );
        // Revoke previews for files that already succeeded
        filePreviews.forEach((url, idx) => {
          if (!failedIndices.has(idx) && url.startsWith("blob:")) {
            URL.revokeObjectURL(url);
          }
        });
        existingQueueItemsRef.current = res.failedItems.map((f, idx) => ({
          index: idx,
          file: f.file,
          fileName: f.file.name,
          fileSize: f.file.size || 1,
          uploadedBytes: f.driveFileId ? f.file.size || 1 : 0,
          progress: f.driveFileId ? 95 : 0,
          status: "failed",
          error: f.message,
          driveFileId: f.driveFileId,
        }));
        setSelectedFiles(failedFilesOnly);
        setFilePreviews(failedFilesOnly.map((f) => URL.createObjectURL(f)));
        toast.error(
          `${res.uploadedItems.length} photo(s) saved, ${res.failedItems.length} failed. Click "Retry Failed" to resume.`,
        );
        return;
      }

      toast.success(
        `Successfully uploaded ${res.uploadedItems.length} photo(s) to Google Drive vault & synced with website!`,
      );
      setIsAddModalOpen(false);
      resetForm();
    },
    onError: (err: any) => {
      uploadAbortRef.current = null;
      uploadPausedRef.current = false;
      setIsUploadPaused(false);
      toast.error(err?.message || "Failed to upload photos to Google Drive.");
    },
  });

  // Mutation to Add Photo via Google Drive link
  const addPhotoMutation = useMutation({
    mutationFn: async (payload: any) => {
      return createStudioMedia({ data: payload });
    },
    onSuccess: () => {
      toast.success("Photo registered successfully in vault & synced to website!");
      setIsAddModalOpen(false);
      resetForm();
      queryClient.invalidateQueries({ queryKey: ["studio", "media"] });
      queryClient.invalidateQueries({ queryKey: ["media", "categories"] });
      queryClient.invalidateQueries({ queryKey: ["public-gallery"] });
      queryClient.invalidateQueries({ queryKey: ["home-content"] });
      queryClient.invalidateQueries({ queryKey: ["public"] });
      refetch();
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to add photo. Please verify the Drive link.");
    },
  });

  const evictAndRefreshAfterDelete = (items: any[]) => {
    for (const item of items) {
      const targetId = item?.id || item?._id || item?.driveFileId;
      if (targetId) {
        markPhotoDeleted(String(targetId));
        evictFromImageCache(String(targetId));
      }
      if (item?.driveFileId) {
        markPhotoDeleted(String(item.driveFileId));
        evictFromImageCache(String(item.driveFileId));
      }
      if (item?.url) {
        markPhotoDeleted(String(item.url));
        evictFromImageCache(String(item.url));
      }
    }

    queryClient.removeQueries({ queryKey: ["public-gallery"] });
    queryClient.removeQueries({ queryKey: ["homepage-media"] });
    queryClient.removeQueries({ queryKey: ["home-content"] });
    queryClient.removeQueries({ queryKey: ["public-home"] });
    queryClient.removeQueries({ queryKey: ["public"] });
    queryClient.removeQueries({ queryKey: ["case-studies"] });
    queryClient.removeQueries({ queryKey: ["media"] });

    queryClient.invalidateQueries({ queryKey: ["studio"] });
    queryClient.invalidateQueries({ queryKey: ["public-gallery"] });
    queryClient.invalidateQueries({ queryKey: ["home-content"] });
    queryClient.invalidateQueries({ queryKey: ["homepage-media"] });
    queryClient.invalidateQueries({ queryKey: ["public-home"] });
    queryClient.invalidateQueries({ queryKey: ["public"] });
    queryClient.invalidateQueries({ queryKey: ["case-studies"] });
    queryClient.invalidateQueries({ queryKey: ["media"] });
    queryClient.invalidateQueries({ queryKey: ["media", "drive-status"] });
    refetch();
  };

  // Mutation to Delete Photo permanently
  const deletePhotoMutation = useMutation({
    mutationFn: async (id: string) => {
      return deleteStudioMediaAsset({ data: { id } });
    },
    onSuccess: () => {
      toast.success("Photo permanently removed from Google Drive and website.");
      if (assetToDelete) {
        const deletedKey = String(assetToDelete.id || assetToDelete._id || assetToDelete.driveFileId || "");
        if (deletedKey) {
          setSelectedPhotoIds((prev) => prev.filter((id) => id !== deletedKey));
        }
        evictAndRefreshAfterDelete([assetToDelete]);
      } else {
        evictAndRefreshAfterDelete([]);
      }
      setAssetToDelete(null);
      if (selectedAsset) setSelectedAsset(null);
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to delete photo.");
    },
  });

  // Mutation to Bulk Delete Many Photos permanently
  const bulkDeleteMutation = useMutation({
    mutationFn: async (ids: string[]) => {
      return bulkDeleteStudioMediaAssets({ data: { ids } });
    },
    onSuccess: (res, ids) => {
      const deletedSet = new Set(ids);
      const deletedAssets = (media ?? []).filter((m: any) => {
        const key = String(m.id || m._id || m.driveFileId || "");
        return deletedSet.has(key);
      });
      toast.success(`Successfully deleted ${res.deletedCount} photo(s) from Google Drive & website.`);
      setIsBulkDeleteOpen(false);
      setSelectedPhotoIds([]);
      if (selectedAsset) {
        const selKey = String(selectedAsset.id || selectedAsset._id || selectedAsset.driveFileId || "");
        if (deletedSet.has(selKey)) setSelectedAsset(null);
      }
      evictAndRefreshAfterDelete(deletedAssets);
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to delete selected photos.");
    },
  });

  // Mutation to Toggle Homepage Visibility
  const toggleHomepageMutation = useMutation({
    mutationFn: (input: { id: string; isHomepageVisible: boolean }) =>
      updateStudioMedia({
        data: {
          id: input.id,
          isHomepageVisible: input.isHomepageVisible,
        },
      }),
    onSuccess: (_data, variables) => {
      toast.success(
        variables.isHomepageVisible
          ? "✓ Added to Homepage Presentation"
          : "○ Hidden from Homepage (Drive file preserved)"
      );
      queryClient.invalidateQueries({ queryKey: ["studio", "media"] });
      queryClient.invalidateQueries({ queryKey: ["home-content"] });
      queryClient.invalidateQueries({ queryKey: ["homepage-media"] });
      queryClient.invalidateQueries({ queryKey: ["public-gallery"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Update failed"),
  });

  // Mutation to Update Order
  const updateOrderMutation = useMutation({
    mutationFn: (input: { id: string; homepageOrder: number }) =>
      updateStudioMedia({
        data: {
          id: input.id,
          homepageOrder: input.homepageOrder,
        },
      }),
    onSuccess: () => {
      toast.success("Homepage order saved.");
      queryClient.invalidateQueries({ queryKey: ["studio", "media"] });
      queryClient.invalidateQueries({ queryKey: ["home-content"] });
      queryClient.invalidateQueries({ queryKey: ["homepage-media"] });
      queryClient.invalidateQueries({ queryKey: ["public-gallery"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Order update failed"),
  });

  const invalidateCategoryQueries = () => {
    queryClient.invalidateQueries({ queryKey: ["media", "categories"] });
    queryClient.invalidateQueries({ queryKey: ["studio", "media"] });
    queryClient.invalidateQueries({ queryKey: ["public-gallery"] });
    queryClient.invalidateQueries({ queryKey: ["homepage-media"] });
    queryClient.invalidateQueries({ queryKey: ["home-content"] });
    queryClient.invalidateQueries({ queryKey: ["public"] });
  };

  // Keep upload category valid if categories change
  useEffect(() => {
    if (managedCategories.length > 0) {
      const exists = managedCategories.some(
        (c) => c.name.toLowerCase() === photoCategory.toLowerCase(),
      );
      if (!exists && photoCategory !== "Uncategorized") {
        setPhotoCategory(managedCategories[0].name);
      }
    }
  }, [managedCategories, photoCategory]);

  // Reset active filter if the currently selected category was removed
  useEffect(() => {
    if (
      category !== "all" &&
      category !== "homepage" &&
      category !== "__uncategorized__" &&
      categoriesResponse?.categories &&
      !categoriesResponse.categories.some((c) => c.name.toLowerCase() === category.toLowerCase())
    ) {
      setCategory("all");
    }
  }, [categoriesResponse, category]);

  const createCategoryMutation = useMutation({
    mutationFn: (data: { name: string; label?: string }) => mediaService.createCategory(data),
    onSuccess: (created) => {
      toast.success(`Category "${created.label || created.name}" added.`);
      setNewCategoryName("");
      invalidateCategoryQueries();
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to add category.");
    },
  });

  const updateCategoryMutation = useMutation({
    mutationFn: (payload: { id: string; oldName: string; name: string }) =>
      mediaService.updateCategory(payload.id, { name: payload.name, label: payload.name }),
    onSuccess: (res, variables) => {
      toast.success(
        `Category updated to "${variables.name}" (${res.updatedPhotosCount} photo(s) preserved).`,
      );
      if (category.toLowerCase() === variables.oldName.toLowerCase()) {
        setCategory(variables.name);
      }
      setEditingCategoryId(null);
      setEditingCategoryValue("");
      invalidateCategoryQueries();
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to update category.");
    },
  });

  const deleteCategoryMutation = useMutation({
    mutationFn: (id: string) => mediaService.deleteCategory(id, "Uncategorized"),
    onSuccess: (res) => {
      toast.success(
        res.movedPhotosCount > 0
          ? `Category "${res.name}" removed. ${res.movedPhotosCount} photo(s) kept safely in All Vault Photos.`
          : `Category "${res.name}" removed.`,
      );
      if (category.toLowerCase() === res.name.toLowerCase()) {
        setCategory("all");
      }
      setDeletingCategory(null);
      invalidateCategoryQueries();
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to remove category.");
    },
  });

  const updateAssetCategoryMutation = useMutation({
    mutationFn: (payload: { id: string; category: string }) =>
      updateStudioMedia({ data: { id: payload.id, category: payload.category } }),
    onSuccess: (_data, variables) => {
      toast.success(`Photo moved to "${variables.category}".`);
      setSelectedAsset((prev: any) =>
        prev ? { ...prev, category: variables.category } : prev,
      );
      invalidateCategoryQueries();
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to update photo category.");
    },
  });

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const selectedProjObj = POPULAR_PROJECTS.find((p) => p.id === photoProject);
    const projTitle =
      customProjectTitle.trim() || selectedProjObj?.title.split(" (")[0] || "The Altamount Penthouse";

    if (selectedFiles.length === 0) {
      toast.error("Please choose or drop image or video files from your device.");
      return;
    }
    uploadDevicePhotosMutation.mutate({
      files: selectedFiles,
      existingItems: existingQueueItemsRef.current,
      metadata: {
        title: photoTitle.trim() || selectedFiles[0]?.name || "Architectural Work",
        caption: photoCaption.trim() || photoTitle.trim() || "Architectural View",
        alt: photoCaption.trim() || photoTitle.trim(),
        category: photoCategory,
        projectId: photoProject,
        projectTitle: projTitle,
        visibility: publishToWebsite ? "website" : "internal",
        isHomepageVisible: featureOnHomepage,
        homepageOrder: homepageOrderInput,
      },
    });
  };

  const filteredMedia = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (media ?? []).filter((m: any) => {
      const mCat = (m.category || "").trim().toLowerCase();
      if (category === "homepage") {
        if (!m.isHomepageVisible) return false;
      } else if (category === "__uncategorized__") {
        if (isVideoMedia(m) && managedCategoryNamesSet.has("videos")) return false;
        if (mCat && mCat !== "uncategorized" && managedCategoryNamesSet.has(mCat)) {
          return false;
        }
      } else if (category.toLowerCase() === "videos" || category.toLowerCase() === "video") {
        if (!isVideoMedia(m) && mCat !== "videos" && mCat !== "video") {
          return false;
        }
      } else if (category !== "all" && mCat !== category.toLowerCase()) {
        return false;
      }
      if (!q) return true;
      return [m.title, m.project_title, m.caption, m.description, ...(m.tags || [])]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [media, category, search, managedCategoryNamesSet]);

  const homepageCount = useMemo(() => {
    return (media ?? []).filter((m: any) => m.isHomepageVisible).length;
  }, [media]);

  const videosCount = useMemo(() => {
    return (media ?? []).filter((m: any) => isVideoMedia(m) || (m.category || "").trim().toLowerCase() === "videos").length;
  }, [media]);

  const total = filteredMedia.length;
  const totalPages = Math.ceil(total / limit) || 1;
  const validPage = Math.min(Math.max(1, page), totalPages);
  const paginatedMedia = useMemo(() => {
    const start = (validPage - 1) * limit;
    return filteredMedia.slice(start, start + limit);
  }, [filteredMedia, validPage, limit]);

  const getAssetSelectionId = (asset: any) =>
    String(asset?.id || asset?._id || asset?.driveFileId || "");

  const selectedIdSet = useMemo(() => new Set(selectedPhotoIds), [selectedPhotoIds]);

  const selectedAssetsList = useMemo(
    () => (media ?? []).filter((m: any) => selectedIdSet.has(getAssetSelectionId(m))),
    [media, selectedIdSet],
  );

  const allPageSelected =
    paginatedMedia.length > 0 &&
    paginatedMedia.every((m: any) => selectedIdSet.has(getAssetSelectionId(m)));

  const toggleSelectPhoto = (asset: any) => {
    const id = getAssetSelectionId(asset);
    if (!id) return;
    setSelectedPhotoIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const toggleSelectPage = () => {
    const pageIds = paginatedMedia.map(getAssetSelectionId).filter(Boolean);
    if (allPageSelected) {
      const pageSet = new Set(pageIds);
      setSelectedPhotoIds((prev) => prev.filter((id) => !pageSet.has(id)));
    } else {
      setSelectedPhotoIds((prev) => Array.from(new Set([...prev, ...pageIds])));
    }
  };

  const selectAllFiltered = () => {
    const allIds = filteredMedia.map(getAssetSelectionId).filter(Boolean);
    setSelectedPhotoIds(allIds);
  };

  return (
    <AppShell>
      <PageTitle
        eyebrow="Google Drive Media Vault"
        title={`Photo Vault & Media (${filteredMedia.length})`}
        actions={
          <>
            <a
              href={driveFolderUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded border border-emerald-600/40 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-600 hover:text-white hover:border-emerald-600 dark:text-emerald-300 dark:hover:bg-emerald-600 dark:hover:text-white font-medium text-xs h-9 px-3.5 cursor-pointer transition-all shadow-xs"
              title="Open Google Drive storage folder"
            >
              <FolderOpen className="size-3.5" />
              <span>Open Google Drive</span>
              <ExternalLink className="size-3 opacity-70" />
            </a>

            <Button
              onClick={() => {
                resetForm();
                setIsAddModalOpen(true);
              }}
              className="bg-accent text-accent-foreground hover:bg-accent/90 gap-1.5 shadow-sm font-medium text-xs h-9 px-4 cursor-pointer"
            >
              <Upload className="size-4" />
              <span>Upload Photos / Videos</span>
            </Button>

            <Link
              to="/"
              target="_blank"
              className="inline-flex items-center gap-1.5 rounded border border-border bg-card h-9 px-3.5 text-xs text-foreground font-medium hover:border-accent hover:text-accent transition-colors"
            >
              <Globe className="size-3.5" />
              <span>View Homepage</span>
              <ExternalLink className="size-3 opacity-60" />
            </Link>
          </>
        }
      />

      {/* Google Drive Live Storage Bar */}
      {driveStatus?.storageQuota && (
        <div className="mb-5 rounded-lg border border-accent/35 bg-accent/5 p-3 sm:p-3.5 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 sm:gap-2 font-medium text-foreground min-w-0">
              <HardDrive className="size-3.5 text-accent shrink-0" />
              <span className="truncate">Google Drive Storage</span>
              {driveStatus.storageQuota.accountEmail && (
                <span className="hidden sm:inline text-[11px] font-mono text-muted-foreground truncate">
                  ({driveStatus.storageQuota.accountEmail})
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 font-mono text-[11px] shrink-0">
              <span className="font-semibold text-foreground whitespace-nowrap">
                {formatStorageSize(driveStatus.storageQuota.usageBytes)}
                {!driveStatus.storageQuota.isUnlimited && driveStatus.storageQuota.limitBytes
                  ? ` / ${formatStorageSize(driveStatus.storageQuota.limitBytes)}`
                  : " used"}
              </span>
              {driveStatus.storageQuota.usedPercent !== null && (
                <span
                  className={`rounded px-1.5 py-0.5 font-bold ${
                    driveStatus.storageQuota.usedPercent >= 90
                      ? "bg-destructive/15 text-destructive"
                      : driveStatus.storageQuota.usedPercent >= 75
                        ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                        : "bg-accent/20 text-accent"
                  }`}
                >
                  {driveStatus.storageQuota.usedPercent}%
                </span>
              )}
            </div>
          </div>

          {!driveStatus.storageQuota.isUnlimited && (
            <Progress
              value={driveStatus.storageQuota.usedPercent ?? 0}
              className={`h-2.5 bg-background/80 border border-border/60 ${
                (driveStatus.storageQuota.usedPercent ?? 0) >= 90
                  ? "[&>div]:bg-destructive"
                  : (driveStatus.storageQuota.usedPercent ?? 0) >= 75
                    ? "[&>div]:bg-amber-500"
                    : ""
              }`}
            />
          )}

          <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
            <span className="truncate min-w-0 flex-1">
              {driveStatus.storageQuota.isUnlimited
                ? "Unlimited Workspace storage"
                : driveStatus.storageQuota.freeBytes !== null
                  ? `${formatStorageSize(driveStatus.storageQuota.freeBytes)} free remaining`
                  : "Storage quota active"}
              {driveStatus.storageQuota.usageInDriveTrashBytes > 0 && (
                <span className="hidden sm:inline ml-2 text-muted-foreground/80">
                  • Trash: {formatStorageSize(driveStatus.storageQuota.usageInDriveTrashBytes)}
                </span>
              )}
            </span>
            <span className="font-mono shrink-0 text-[10px] sm:text-[11px] whitespace-nowrap">
              Drive: {formatStorageSize(driveStatus.storageQuota.usageInDriveBytes)}
            </span>
          </div>
        </div>
      )}

      {/* Filter and Category Bar */}
      <div className="my-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Categories Pill Scroller */}
          <div className="no-scrollbar flex sm:flex-wrap items-center gap-1.5 overflow-x-auto pb-1.5 sm:pb-0 -mx-3.5 px-3.5 sm:mx-0 sm:px-0 w-[calc(100%+1.75rem)] sm:w-auto [&>button]:shrink-0">
            <button
              onClick={() => setCategory("all")}
              className={`rounded border px-3 py-1 text-xs transition-colors cursor-pointer ${
                category === "all"
                  ? "border-accent bg-accent/20 text-foreground font-semibold"
                  : "border-border bg-card text-muted-foreground hover:text-foreground hover:border-border/80"
              }`}
            >
              All Vault Photos (Google Drive)
            </button>

            <button
              onClick={() => setCategory("homepage")}
              className={`rounded border px-3 py-1 text-xs transition-colors cursor-pointer ${
                category === "homepage"
                  ? "border-accent bg-accent/20 text-foreground font-semibold"
                  : "border-border bg-card text-muted-foreground hover:text-foreground hover:border-border/80"
              }`}
            >
              ⭐ Customer Screen (Live)
              <span className="ml-1.5 rounded-full bg-accent px-1.5 py-0.2 text-[9px] text-accent-foreground font-bold">
                {homepageCount}
              </span>
            </button>

            {managedCategories.map((cat) => {
              const isVideosCat = cat.name.trim().toLowerCase() === "videos";
              return (
                <button
                  key={cat.id || cat.name}
                  onClick={() => setCategory(cat.name)}
                  className={`inline-flex items-center gap-1.5 rounded border px-3 py-1 text-xs transition-colors cursor-pointer ${
                    category.toLowerCase() === cat.name.toLowerCase()
                      ? "border-accent bg-accent/20 text-foreground font-semibold"
                      : "border-border bg-card text-muted-foreground hover:text-foreground hover:border-border/80"
                  }`}
                >
                  {isVideosCat && <Film className="size-3 text-accent shrink-0" />}
                  <span>{cat.label || cat.name}</span>
                  {isVideosCat && videosCount > 0 && (
                    <span className="rounded-full bg-muted px-1.5 py-0.2 text-[9px] text-foreground font-semibold">
                      {videosCount}
                    </span>
                  )}
                </button>
              );
            })}

            {uncategorizedCount > 0 && (
              <button
                onClick={() => setCategory("__uncategorized__")}
                className={`rounded border px-3 py-1 text-xs transition-colors cursor-pointer ${
                  category === "__uncategorized__"
                    ? "border-accent bg-accent/20 text-foreground font-semibold"
                    : "border-border bg-card text-muted-foreground hover:text-foreground hover:border-border/80"
                }`}
                title="Photos whose category was removed — safely preserved in vault"
              >
                Uncategorized
                <span className="ml-1.5 rounded-full bg-muted px-1.5 py-0.2 text-[9px] text-foreground font-semibold">
                  {uncategorizedCount}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setDeletingCategory(null);
                setEditingCategoryId(null);
                setIsCategoryModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded border border-dashed border-accent/60 bg-accent/10 px-3 py-1 text-xs font-medium text-accent hover:bg-accent/20 transition-colors cursor-pointer"
              title="Add, rename, or remove categories without deleting any photos"
            >
              <Pencil className="size-3" />
              <span>Manage Categories</span>
            </button>
          </div>

          {/* Search & Limit */}
          <div className="flex items-center gap-3 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                placeholder="Search photo, project, tag..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8 h-8 text-xs bg-card"
              />
            </div>

            <select
              value={limit}
              onChange={(e) => setLimit(Number(e.target.value))}
              className="rounded border border-border bg-card px-2 py-1 text-xs text-foreground h-8 cursor-pointer focus:outline-none focus:ring-1 focus:ring-accent focus:border-accent"
            >
              <option value={12}>12 / page</option>
              <option value={24}>24 / page</option>
              <option value={48}>48 / page</option>
            </select>
          </div>
        </div>

        {/* Counter Info & Bulk Selection Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground pt-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <span>
              Showing {total > 0 ? (validPage - 1) * limit + 1 : 0} –{" "}
              {Math.min(validPage * limit, total)} of {total} photos
            </span>
            {paginatedMedia.length > 0 && (
              <button
                type="button"
                onClick={toggleSelectPage}
                className="inline-flex items-center gap-1.5 rounded border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-foreground hover:border-accent hover:text-accent transition-colors cursor-pointer"
              >
                {allPageSelected ? (
                  <CheckSquare className="size-3.5 text-accent" />
                ) : (
                  <Square className="size-3.5 text-muted-foreground" />
                )}
                <span>{allPageSelected ? "Deselect Page" : `Select Page (${paginatedMedia.length})`}</span>
              </button>
            )}
            {total > paginatedMedia.length && (
              <button
                type="button"
                onClick={selectAllFiltered}
                className="inline-flex items-center gap-1 rounded border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-muted-foreground hover:border-accent hover:text-foreground transition-colors cursor-pointer"
              >
                Select All ({total})
              </button>
            )}
          </div>

          <span className="font-mono text-[11px]">
            Page {validPage} of {totalPages}
          </span>
        </div>

        {/* Active Multi-Select Bulk Action Bar */}
        {selectedPhotoIds.length > 0 && (
          <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5">
              <Badge variant="secondary" className="font-mono text-[11px] bg-accent/20 text-foreground">
                {selectedPhotoIds.length} photo{selectedPhotoIds.length === 1 ? "" : "s"} selected
              </Badge>
              <span className="text-muted-foreground hidden sm:inline">
                Click any photo to toggle selection
              </span>
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSelectedPhotoIds([])}
                className="h-8 px-3 text-xs cursor-pointer"
              >
                Clear
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => setIsBulkDeleteOpen(true)}
                disabled={bulkDeleteMutation.isPending}
                className="h-8 px-3.5 text-xs gap-1.5 cursor-pointer"
              >
                <Trash2 className="size-3.5" />
                <span>Delete Selected ({selectedPhotoIds.length})</span>
              </Button>
            </div>
          </div>
        )}
      </div>

      {isLoading && <LoadingBlock label="Connecting to Google Drive vault & database…" />}
      {error && <ErrorBlock error={error} onRetry={() => refetch()} />}

      {/* MASONRY / EDITORIAL MEDIA GRID */}
      {media && (
        <>
          {paginatedMedia.length === 0 ? (
            <div className="rounded border border-dashed border-border p-12 text-center my-8 bg-card/40">
              <ImageIcon className="mx-auto size-10 text-muted-foreground/50 mb-3" />
              <h3 className="font-display text-lg text-foreground">No photographs found</h3>
              <p className="text-xs text-muted-foreground mt-1 max-w-md mx-auto">
                {category === "homepage"
                  ? "You have not selected any photos for the homepage yet. Switch to 'All Works' to choose photos for your homepage."
                  : "No photos match the selected category or search filter. Upload a new photo to Google Drive."}
              </p>
              <Button
                onClick={() => setIsAddModalOpen(true)}
                className="mt-4 bg-accent text-accent-foreground text-xs"
              >
                <Plus className="size-3.5 mr-1" /> Add Photos to Vault
              </Button>
            </div>
          ) : (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {paginatedMedia.map((asset: any) => {
                const isHomepage = asset.isHomepageVisible;
                const selectionId = getAssetSelectionId(asset);
                const isSelected = selectedIdSet.has(selectionId);
                return (
                  <div
                    key={asset.id || asset._id}
                    className={`group relative rounded border bg-card overflow-hidden flex flex-col transition-all shadow-xs hover:shadow-md ${
                      isSelected
                        ? "border-destructive ring-2 ring-destructive/50"
                        : isHomepage
                          ? "border-accent/80 ring-1 ring-accent/30"
                          : "border-border hover:border-border/80"
                    }`}
                  >
                      {/* Image / Video Preview Container */}
                    <div
                      className="relative aspect-[4/3] overflow-hidden bg-muted cursor-pointer"
                      onClick={() => {
                        if (selectedPhotoIds.length > 0) {
                          toggleSelectPhoto(asset);
                        } else {
                          setSelectedAsset(asset);
                        }
                      }}
                    >
                      {isVideoMedia(asset) ? (
                        <DriveVideoThumbnail media={asset} />
                      ) : (
                        <DriveImage
                          src={asset.url}
                          fallbackUrls={[asset.thumbnail_url, asset.thumbnailUrl]}
                          alt={asset.title}
                          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                          wrapperClassName="size-full"
                        />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-0 group-hover:opacity-80 transition-opacity pointer-events-none" />

                      {/* Top Badges & Multi-Select Checkbox */}
                      <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 z-20">
                        <span className="bg-black/75 backdrop-blur-md px-2 py-0.5 rounded text-[10px] text-white font-medium pointer-events-none truncate">
                          {asset.category?.replace(/_/g, " ")}
                        </span>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleSelectPhoto(asset);
                          }}
                          aria-label={isSelected ? "Deselect photo" : "Select photo"}
                          title={isSelected ? "Deselect photo" : "Select photo for bulk delete"}
                          className={`size-6 rounded flex items-center justify-center border transition-all cursor-pointer shrink-0 ${
                            isSelected
                              ? "bg-destructive border-destructive text-white shadow-md opacity-100"
                              : selectedPhotoIds.length > 0
                                ? "bg-black/65 border-white/70 text-white opacity-100"
                                : "bg-black/60 border-white/60 text-white opacity-95 md:opacity-0 md:group-hover:opacity-100 hover:bg-black/85"
                          }`}
                        >
                          {isSelected && <Check className="size-3.5 stroke-[3]" />}
                        </button>
                      </div>

                      {/* Hover action overlay */}
                      <div className="absolute inset-0 flex items-center justify-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity z-10 pointer-events-none">
                        <span className="rounded bg-black/75 backdrop-blur px-2.5 py-1 text-xs text-white flex items-center gap-1 border border-white/20">
                          <Eye className="h-3.5 w-3.5" />{" "}
                          {selectedPhotoIds.length > 0
                            ? "Toggle Select"
                            : isVideoMedia(asset)
                              ? "Play Video"
                              : "Inspect Photo"}
                        </span>
                      </div>
                    </div>

                    {/* Asset Details & Owner Controls */}
                    <div className="p-3.5 flex-1 flex flex-col justify-between space-y-3 text-xs bg-card">
                      <div>
                        <p className="font-display font-medium text-xs text-foreground leading-snug line-clamp-1" title={asset.title}>
                          {asset.title}
                        </p>
                        <p className="text-[11px] text-muted-foreground line-clamp-1 mt-0.5">
                          {asset.project_title || asset.description || asset.caption || "Studio Archive"}
                        </p>
                      </div>

                      {/* Action Bar: Toggle Customer Screen Visibility & Delete */}
                      <div className="pt-2 border-t border-border flex items-center justify-between gap-2">
                        <Button
                          size="sm"
                          variant={isHomepage ? "default" : "outline"}
                          className={`h-8 px-2.5 text-xs flex-1 cursor-pointer font-medium transition-all ${
                            isHomepage
                              ? "bg-accent text-accent-foreground hover:bg-accent/90 shadow-xs"
                              : "border-border text-foreground hover:border-accent hover:bg-accent/15 hover:text-accent"
                          }`}
                          onClick={() =>
                            toggleHomepageMutation.mutate({
                              id: asset.id || asset._id,
                              isHomepageVisible: !isHomepage,
                            })
                          }
                          disabled={toggleHomepageMutation.isPending}
                        >
                          {isHomepage ? (
                            <>
                              <Check className="h-3.5 w-3.5 mr-1.5 text-accent-foreground shrink-0" />
                              <span>Featured on Homepage</span>
                            </>
                          ) : (
                            <>
                              <Plus className="h-3.5 w-3.5 mr-1.5 text-accent shrink-0" />
                              <span>Show on Homepage</span>
                            </>
                          )}
                        </Button>

                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setAssetToDelete(asset)}
                          className="h-8 px-2 text-destructive hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                          title="Delete photo permanently from Google Drive & database"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div className="mt-8 border-t border-border pt-6 flex flex-col sm:flex-row items-center justify-between gap-4">
              <Button
                variant="outline"
                size="sm"
                disabled={validPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="text-xs"
              >
                Previous
              </Button>

              <div className="flex items-center gap-1.5 flex-wrap justify-center">
                {getPaginationPages(validPage, totalPages).map((item, idx) =>
                  item === "..." ? (
                    <span
                      key={`dots-${idx}`}
                      className="px-1.5 text-xs font-mono text-muted-foreground select-none"
                    >
                      ...
                    </span>
                  ) : (
                    <button
                      key={`p-${item}`}
                      onClick={() => setPage(item)}
                      className={`h-7 min-w-7 px-1.5 rounded border text-xs font-mono transition-colors cursor-pointer ${
                        item === validPage
                          ? "border-accent bg-accent text-accent-foreground font-bold"
                          : "border-border bg-card text-foreground hover:border-accent"
                      }`}
                    >
                      {item}
                    </button>
                  ),
                )}
              </div>

              <Button
                variant="outline"
                size="sm"
                disabled={validPage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="text-xs"
              >
                Next
              </Button>
            </div>
          )}
        </>
      )}

      {/* ========================================================================= */}
      {/* 1. ADD / UPLOAD PHOTOS TO GOOGLE DRIVE MODAL */}
      {/* ========================================================================= */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm animate-in fade-in">
          <div className="relative max-w-2xl w-full rounded-lg border border-border bg-card shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
            {/* Modal Header */}
            <div className="flex items-center justify-between p-4 sm:p-5 border-b border-border bg-muted/30">
              <div className="flex items-center gap-2.5">
                <div className="size-8 rounded bg-accent/20 border border-accent/40 flex items-center justify-center text-accent">
                  <UploadCloud className="size-4" />
                </div>
                <div>
                  <h3 className="font-display text-base sm:text-lg text-foreground">
                    Upload Photos &amp; Videos to Drive Vault
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Direct upload to your connected Google Drive vault
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={uploadDevicePhotosMutation.isPending}
                onClick={() => {
                  resetForm();
                  setIsAddModalOpen(false);
                }}
                className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <X className="size-5" />
              </button>
            </div>

            {/* Modal Body Form */}
            <form onSubmit={handleAddSubmit} className="p-4 sm:p-6 overflow-y-auto space-y-4 flex-1">
              {/* Device Multi-file Dropzone */}
              <div className="space-y-3">
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    handleFilesChange(e.dataTransfer.files);
                  }}
                  onClick={() => {
                    if (!uploadDevicePhotosMutation.isPending) {
                      fileInputRef.current?.click();
                    }
                  }}
                  className={`relative rounded-lg border-2 border-dashed p-6 text-center transition-colors ${
                    uploadDevicePhotosMutation.isPending
                      ? "border-border bg-muted/10 opacity-60 cursor-not-allowed"
                      : isDragging
                        ? "border-accent bg-accent/10 cursor-pointer"
                        : "border-border hover:border-accent/60 bg-muted/20 cursor-pointer"
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    disabled={uploadDevicePhotosMutation.isPending}
                    accept="image/*,video/*"
                    onChange={(e) => handleFilesChange(e.target.files)}
                    className="hidden"
                  />

                  <div className="flex flex-col items-center gap-2">
                    <div className="size-12 rounded-full bg-accent/15 border border-accent/30 flex items-center justify-center text-accent">
                      <UploadCloud className="size-6" />
                    </div>
                    <div>
                      <p className="text-xs font-medium text-foreground">
                        Click to select photos/videos or drag & drop here
                      </p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        Select one or multiple high-res photographs (JPG, PNG, WEBP, MP4)
                      </p>
                    </div>
                  </div>
                </div>

                {/* Previews Strip */}
                {selectedFiles.length > 0 && (
                  <div className="rounded border border-border bg-muted/40 p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs font-medium text-foreground">
                      <span>Selected Files ({selectedFiles.length})</span>
                      <span className="text-[11px] text-muted-foreground font-mono">
                        {(selectedFiles.reduce((acc, f) => acc + f.size, 0) / (1024 * 1024)).toFixed(2)} MB total
                      </span>
                    </div>
                    <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 max-h-40 overflow-y-auto pt-1">
                      {filePreviews.map((url, idx) => {
                        const fileItem = uploadProgress?.fileItems?.[idx];
                        const fileStatus = fileItem?.status || uploadProgress?.fileStatuses?.[idx];
                        const filePct = fileItem?.progress ?? 0;
                        const isSaved = fileStatus === "saved";
                        const isFailed = fileStatus === "failed";
                        const isActive =
                          fileStatus === "preparing" ||
                          fileStatus === "uploading" ||
                          fileStatus === "retrying" ||
                          fileStatus === "processing";
                        const isCancelled = fileStatus === "cancelled";

                        return (
                          <div
                            key={idx}
                            title={
                              fileItem?.error
                                ? `${selectedFiles[idx]?.name}: ${fileItem.error}`
                                : selectedFiles[idx]?.name
                            }
                            className={`group relative aspect-square rounded overflow-hidden border bg-black shadow-xs ${
                              isSaved
                                ? "border-emerald-500"
                                : isFailed
                                  ? "border-destructive"
                                  : isActive
                                    ? "border-accent ring-1 ring-accent"
                                    : isCancelled
                                      ? "border-border opacity-50"
                                      : "border-border"
                            }`}
                          >
                            {selectedFiles[idx] &&
                            (selectedFiles[idx].type.startsWith("video/") ||
                              /\.(mp4|mov|webm|m4v|3gp|mkv|avi)$/i.test(selectedFiles[idx].name)) ? (
                              <>
                                <video
                                  src={url}
                                  muted
                                  playsInline
                                  preload="metadata"
                                  className="size-full object-cover"
                                />
                                <span className="absolute bottom-0.5 left-0.5 flex size-4 items-center justify-center rounded bg-black/80 text-white pointer-events-none">
                                  <Film className="size-2.5" />
                                </span>
                              </>
                            ) : (
                              <img
                                src={url}
                                alt="preview"
                                loading="lazy"
                                decoding="async"
                                className="size-full object-cover"
                              />
                            )}

                            {isActive && (
                              <div className="absolute inset-0 bg-black/60 flex flex-col items-center justify-center gap-0.5">
                                <RefreshCw className="size-3.5 text-white animate-spin" />
                                <span className="text-[9px] font-mono text-white font-semibold">
                                  {fileStatus === "retrying"
                                    ? "Retry"
                                    : fileStatus === "processing"
                                      ? "Save"
                                      : `${filePct}%`}
                                </span>
                              </div>
                            )}

                            {isSaved && (
                              <div className="absolute top-1 left-1 z-10 flex size-5 items-center justify-center rounded-full bg-emerald-600 text-white shadow">
                                <Check className="size-3 stroke-[3]" />
                              </div>
                            )}

                            {isFailed && (
                              <div className="absolute top-1 left-1 z-10 flex size-5 items-center justify-center rounded-full bg-destructive text-white shadow">
                                <AlertTriangle className="size-3" />
                              </div>
                            )}

                            {/* Remove / Cancel single file */}
                            {!isSaved && !isCancelled && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  if (uploadDevicePhotosMutation.isPending) {
                                    cancelledIndicesRef.current.add(idx);
                                  } else {
                                    handleRemoveSelectedFile(idx);
                                  }
                                }}
                                title={
                                  uploadDevicePhotosMutation.isPending
                                    ? "Cancel this upload"
                                    : "Remove this photo"
                                }
                                aria-label="Remove or cancel photo"
                                className="absolute top-1 right-1 z-10 flex size-5 items-center justify-center rounded-full bg-black/85 text-white hover:bg-destructive hover:text-white transition-all shadow-md border border-white/30 cursor-pointer"
                              >
                                <X className="size-3" />
                              </button>
                            )}

                            <span className="absolute bottom-0.5 right-0.5 rounded bg-black/80 px-1 text-[8px] text-white font-mono pointer-events-none">
                              #{idx + 1}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Title & Category */}
              <div className="grid sm:grid-cols-2 gap-3 pt-1">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-foreground">Photo Title / Space Name</label>
                  <Input
                    placeholder="e.g. Master Suite & Acoustic Wall"
                    value={photoTitle}
                    onChange={(e) => setPhotoTitle(e.target.value)}
                    className="text-xs bg-background"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-foreground">Category *</label>
                  <select
                    value={photoCategory}
                    onChange={(e) => setPhotoCategory(e.target.value)}
                    className="w-full rounded border border-border bg-background px-3 py-2 text-xs text-foreground cursor-pointer focus:outline-none focus:ring-1 focus:ring-accent focus:border-accent"
                  >
                    {managedCategories.map((cat) => (
                      <option key={cat.id || cat.name} value={cat.name}>
                        {cat.label || cat.name}
                      </option>
                    ))}
                    <option value="Uncategorized">Uncategorized</option>
                  </select>
                </div>
              </div>

              {/* Caption / Description */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">
                  Architectural Description / Caption
                </label>
                <Input
                  placeholder="e.g. Honed silver travertine hearth with bespoke smoked oak wall paneling."
                  value={photoCaption}
                  onChange={(e) => setPhotoCaption(e.target.value)}
                  className="text-xs bg-background"
                />
              </div>

              {/* Live Resumable Upload Progress Panel */}
              {uploadProgress && (
                <div className="rounded-lg border border-accent/40 bg-accent/10 p-3 sm:p-3.5 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 sm:gap-2 font-medium text-foreground min-w-0">
                      {uploadDevicePhotosMutation.isPending ? (
                        isUploadPaused ? (
                          <Pause className="size-3.5 text-amber-600 shrink-0" />
                        ) : (
                          <RefreshCw className="size-3.5 text-accent animate-spin shrink-0" />
                        )
                      ) : uploadProgress.failedFiles > 0 ? (
                        <AlertTriangle className="size-3.5 text-destructive shrink-0" />
                      ) : (
                        <CheckCircle2 className="size-3.5 text-emerald-600 shrink-0" />
                      )}
                      <span className="truncate">
                        {uploadDevicePhotosMutation.isPending
                          ? isUploadPaused
                            ? "Upload paused"
                            : "Uploading directly to Google Drive…"
                          : uploadProgress.failedFiles > 0
                            ? `${uploadProgress.savedFiles} saved, ${uploadProgress.failedFiles} failed`
                            : "All photos uploaded"}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 font-mono text-[11px] shrink-0">
                      <span className="font-semibold text-foreground whitespace-nowrap">
                        {uploadProgress.savedFiles} / {uploadProgress.totalFiles} saved
                      </span>
                      <span className="rounded bg-accent/20 px-1.5 py-0.5 text-accent font-bold">
                        {uploadProgress.percent}%
                      </span>
                    </div>
                  </div>

                  <Progress
                    value={uploadProgress.percent}
                    className="h-2.5 bg-background/80 border border-border/60"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <span className="truncate min-w-0 flex-1">
                      {uploadProgress.processedPercent}% processed · {uploadProgress.successPercent}% successful
                      {uploadProgress.activeFiles > 0 && ` · ${uploadProgress.activeFiles} active`}
                      {uploadProgress.pendingFiles > 0 && ` · ${uploadProgress.pendingFiles} pending`}
                    </span>
                    <span className="font-mono shrink-0 text-[10px] sm:text-[11px] whitespace-nowrap">
                      {(uploadProgress.uploadedBytes / (1024 * 1024)).toFixed(1)} /{" "}
                      {(uploadProgress.totalBytes / (1024 * 1024)).toFixed(1)} MB
                    </span>
                  </div>

                  {/* Pause / Resume & Retry Failed Controls */}
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    {uploadDevicePhotosMutation.isPending && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          const next = !uploadPausedRef.current;
                          uploadPausedRef.current = next;
                          setIsUploadPaused(next);
                        }}
                        className="h-7 px-2.5 text-[11px] gap-1 cursor-pointer"
                      >
                        {isUploadPaused ? (
                          <>
                            <Play className="size-3" />
                            <span>Resume</span>
                          </>
                        ) : (
                          <>
                            <Pause className="size-3" />
                            <span>Pause</span>
                          </>
                        )}
                      </Button>
                    )}

                    {!uploadDevicePhotosMutation.isPending && uploadProgress.failedFiles > 0 && selectedFiles.length > 0 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          uploadDevicePhotosMutation.mutate({
                            files: selectedFiles,
                            existingItems: existingQueueItemsRef.current,
                            metadata: {
                              title: photoTitle.trim() || selectedFiles[0]?.name || "Architectural Work",
                              caption: photoCaption.trim() || photoTitle.trim() || "Architectural View",
                              alt: photoCaption.trim() || photoTitle.trim(),
                              category: photoCategory,
                              projectId: photoProject,
                              projectTitle:
                                photoProject === "custom"
                                  ? customProjectTitle.trim() || "General"
                                  : POPULAR_PROJECTS.find((p) => p.id === photoProject)?.title || "General",
                              visibility: publishToWebsite ? "website" : "studio_only",
                              isFeatured: featureOnHomepage,
                              isHomepageVisible: featureOnHomepage,
                              homepageOrder: homepageOrderInput,
                              tags: [photoCategory, "Google Drive Vault", "Studio Photography"],
                            },
                          });
                        }}
                        className="h-7 px-2.5 text-[11px] gap-1 border-destructive/40 text-destructive hover:bg-destructive/10 cursor-pointer"
                      >
                        <RotateCcw className="size-3" />
                        <span>Retry Failed ({selectedFiles.length})</span>
                      </Button>
                    )}
                  </div>

                  {uploadProgress.errors.length > 0 && !uploadDevicePhotosMutation.isPending && (
                    <div className="rounded border border-destructive/30 bg-destructive/10 p-2 text-[11px] text-destructive space-y-0.5 max-h-20 overflow-y-auto">
                      {uploadProgress.errors.slice(0, 5).map((e, i) => (
                        <p key={i} className="truncate">
                          {e.fileName}: {e.message}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Submit Buttons */}
              <div className="pt-4 border-t border-border flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    if (uploadDevicePhotosMutation.isPending) {
                      uploadAbortRef.current?.abort();
                    } else {
                      resetForm();
                      setIsAddModalOpen(false);
                    }
                  }}
                  className="text-xs w-full sm:w-auto cursor-pointer"
                >
                  {uploadDevicePhotosMutation.isPending ? "Stop Upload" : "Cancel"}
                </Button>
                <Button
                  type="submit"
                  disabled={uploadDevicePhotosMutation.isPending}
                  className="bg-accent text-accent-foreground hover:bg-accent/90 text-xs px-5 w-full sm:w-auto cursor-pointer gap-1.5 font-medium"
                >
                  {uploadDevicePhotosMutation.isPending ? (
                    <>
                      <RefreshCw className="size-3.5 animate-spin" />
                      <span>
                        Uploading {uploadProgress?.completedFiles ?? 0} /{" "}
                        {uploadProgress?.totalFiles ?? selectedFiles.length}…
                      </span>
                    </>
                  ) : (
                    <>
                      <UploadCloud className="size-3.5" />
                      <span>
                        Upload to Drive ({selectedFiles.length || 1}{" "}
                        {selectedFiles.length > 0 &&
                        selectedFiles.every(
                          (f) => f.type.startsWith("video/") || /\.(mp4|mov|webm|m4v|3gp|mkv|avi)$/i.test(f.name),
                        )
                          ? (selectedFiles.length || 1) === 1
                            ? "Video"
                            : "Videos"
                          : selectedFiles.some(
                                (f) => f.type.startsWith("video/") || /\.(mp4|mov|webm|m4v|3gp|mkv|avi)$/i.test(f.name),
                              )
                            ? (selectedFiles.length || 1) === 1
                              ? "File"
                              : "Files"
                            : (selectedFiles.length || 1) === 1
                              ? "Photo"
                              : "Photos"})
                      </span>
                    </>
                  )}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2. SAFETY CONFIRMATION DELETE MODAL */}
      {/* ========================================================================= */}
      {assetToDelete && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm animate-in fade-in">
          <div className="relative max-w-md w-full rounded border border-destructive/40 bg-card p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="size-10 rounded-full bg-destructive/15 text-destructive flex items-center justify-center shrink-0">
                <AlertTriangle className="size-5" />
              </div>
              <div>
                <h3 className="font-display text-base text-foreground">
                  Delete Photograph Permanently?
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  This will permanently delete the photograph and remove it from your website and studio vault.
                </p>
              </div>
            </div>

            {/* Photo preview thumbnail */}
            <div className="rounded border border-border bg-muted/40 p-2.5 flex items-center gap-3">
              <div className="size-14 rounded overflow-hidden bg-black shrink-0">
                <DriveImage
                  src={assetToDelete.url}
                  fallbackUrls={[assetToDelete.thumbnail_url, assetToDelete.thumbnailUrl]}
                  alt={assetToDelete.title}
                  className="size-full object-cover"
                  wrapperClassName="size-full"
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-foreground truncate">{assetToDelete.title}</p>
                <p className="text-[11px] text-muted-foreground truncate">{assetToDelete.project_title}</p>
                {assetToDelete.isHomepageVisible && (
                  <Badge variant="outline" className="text-[9px] mt-1 border-accent/50 text-accent">
                    Live on Homepage
                  </Badge>
                )}
              </div>
            </div>

            {/* Delete Actions */}
            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-border">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setAssetToDelete(null)}
                disabled={deletePhotoMutation.isPending}
                className="text-xs cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                size="sm"
                variant="destructive"
                onClick={() => {
                  const targetId = assetToDelete.id || assetToDelete._id || assetToDelete.driveFileId;
                  if (targetId) {
                    deletePhotoMutation.mutate(String(targetId));
                  }
                }}
                disabled={deletePhotoMutation.isPending}
                className="text-xs gap-1.5 cursor-pointer"
              >
                <Trash2 className="size-3.5" />
                <span>{deletePhotoMutation.isPending ? "Deleting…" : "Delete Permanently"}</span>
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2B. BULK DELETE CONFIRMATION MODAL */}
      {/* ========================================================================= */}
      {isBulkDeleteOpen && selectedPhotoIds.length > 0 && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm animate-in fade-in">
          <div className="relative max-w-md w-full rounded border border-destructive/40 bg-card p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="size-10 rounded-full bg-destructive/15 text-destructive flex items-center justify-center shrink-0">
                <AlertTriangle className="size-5" />
              </div>
              <div>
                <h3 className="font-display text-base text-foreground">
                  Delete {selectedPhotoIds.length} Photograph{selectedPhotoIds.length === 1 ? "" : "s"} Permanently?
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  This will permanently remove all {selectedPhotoIds.length} selected photo{selectedPhotoIds.length === 1 ? "" : "s"} from Google Drive, your website, and the studio vault.
                </p>
              </div>
            </div>

            {/* Selected thumbnails preview strip */}
            {selectedAssetsList.length > 0 && (
              <div className="rounded border border-border bg-muted/40 p-2.5 space-y-2">
                <div className="grid grid-cols-6 gap-1.5">
                  {selectedAssetsList.slice(0, 11).map((item: any) => (
                    <div
                      key={getAssetSelectionId(item)}
                      className="aspect-square rounded overflow-hidden bg-black border border-border/60"
                    >
                      <DriveImage
                        src={item.url}
                        fallbackUrls={[item.thumbnail_url, item.thumbnailUrl]}
                        alt={item.title}
                        className="size-full object-cover"
                        wrapperClassName="size-full"
                      />
                    </div>
                  ))}
                  {selectedAssetsList.length > 11 && (
                    <div className="aspect-square rounded bg-muted border border-border flex items-center justify-center text-[11px] font-mono font-semibold text-foreground">
                      +{selectedAssetsList.length - 11}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-border">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsBulkDeleteOpen(false)}
                disabled={bulkDeleteMutation.isPending}
                className="text-xs cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                size="sm"
                variant="destructive"
                onClick={() => bulkDeleteMutation.mutate(selectedPhotoIds)}
                disabled={bulkDeleteMutation.isPending}
                className="text-xs gap-1.5 cursor-pointer"
              >
                <Trash2 className="size-3.5" />
                <span>
                  {bulkDeleteMutation.isPending
                    ? `Deleting ${selectedPhotoIds.length}…`
                    : `Delete ${selectedPhotoIds.length} Permanently`}
                </span>
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 3. HIGH-RES LIGHTBOX / INSPECTOR MODAL */}
      {/* ========================================================================= */}
      {selectedAsset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-0 sm:p-4 backdrop-blur-md animate-in fade-in">
          <div className="relative max-w-4xl w-full h-[100dvh] sm:h-auto sm:max-h-[92dvh] rounded-none sm:rounded border-0 sm:border sm:border-white/20 bg-card overflow-y-auto md:overflow-hidden shadow-2xl">
            <button
              onClick={() => setSelectedAsset(null)}
              className="sticky sm:absolute top-3 right-3 sm:top-4 sm:right-4 float-right sm:float-none z-20 m-3 sm:m-0 rounded-full bg-black/75 border border-white/20 p-2 text-white hover:bg-black transition-colors cursor-pointer"
              aria-label="Close asset preview"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="grid md:grid-cols-2 clear-both sm:clear-none">
              <div className="bg-black flex items-center justify-center p-3 sm:p-4 h-[44dvh] min-h-[240px] md:h-auto md:min-h-[340px]">
                {isVideoMedia(selectedAsset) ? (
                  <DriveVideoPlayer
                    media={selectedAsset}
                    className="max-h-full md:max-h-[70vh] w-full rounded bg-black"
                  />
                ) : (
                  <DriveImage
                    src={selectedAsset.url}
                    fallbackUrls={[selectedAsset.thumbnail_url, selectedAsset.thumbnailUrl]}
                    alt={selectedAsset.title}
                    className="max-h-full md:max-h-[70vh] w-full object-contain rounded"
                    wrapperClassName="w-full h-full flex items-center justify-center"
                  />
                )}
              </div>

              <div className="p-4 sm:p-6 pb-8 sm:pb-6 flex flex-col justify-between space-y-4 text-xs md:max-h-[85vh] md:overflow-y-auto">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={selectedAsset.category || "Uncategorized"}
                      disabled={updateAssetCategoryMutation.isPending}
                      onChange={(e) => {
                        const targetId = selectedAsset.id || selectedAsset._id;
                        if (targetId) {
                          updateAssetCategoryMutation.mutate({
                            id: String(targetId),
                            category: e.target.value,
                          });
                        }
                      }}
                      aria-label="Change photo category"
                      className="rounded border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-foreground cursor-pointer focus:outline-none focus:ring-1 focus:ring-accent focus:border-accent"
                    >
                      {managedCategories.map((cat) => (
                        <option key={cat.id || cat.name} value={cat.name}>
                          {cat.label || cat.name}
                        </option>
                      ))}
                      <option value="Uncategorized">Uncategorized</option>
                    </select>
                    {selectedAsset.isHomepageVisible ? (
                      <Badge className="text-[10px] bg-accent text-accent-foreground">
                        ★ Showing on Homepage
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-[10px]">
                        Hidden from Homepage
                      </Badge>
                    )}
                  </div>
                  <h3 className="mt-2 font-display text-2xl font-normal text-foreground leading-tight">
                    {selectedAsset.title}
                  </h3>
                  <p className="text-sm text-accent mt-0.5">{selectedAsset.project_title}</p>

                  <div className="mt-4 space-y-2 border-t border-border pt-3">
                    <p className="text-muted-foreground leading-relaxed">
                      {selectedAsset.description || selectedAsset.caption || "No description provided."}
                    </p>
                    {selectedAsset.driveFileId && (
                      <p className="font-mono text-[10px] text-muted-foreground">
                        Google Drive File ID: {selectedAsset.driveFileId}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-1 pt-1">
                      {(selectedAsset.tags || []).map((tag: string) => (
                        <span
                          key={tag}
                          className="rounded bg-muted px-2 py-0.5 text-[10px] text-muted-foreground font-medium"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-3 border-t border-border pt-4">
                  <div className="flex items-center justify-between text-muted-foreground text-[11px]">
                    <span>Uploaded by {selectedAsset.uploaded_by || "Owner"}</span>
                    <span>{shortDate(selectedAsset.upload_date || selectedAsset.createdAt)}</span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant={selectedAsset.isHomepageVisible ? "default" : "outline"}
                      className={`text-xs flex-1 cursor-pointer font-medium transition-all ${
                        selectedAsset.isHomepageVisible
                          ? "bg-accent text-accent-foreground hover:bg-accent/90 shadow-xs"
                          : "border-border text-foreground hover:border-accent hover:bg-accent/15 hover:text-accent"
                      }`}
                      onClick={() => {
                        const newVis = !selectedAsset.isHomepageVisible;
                        toggleHomepageMutation.mutate({
                          id: selectedAsset.id || selectedAsset._id,
                          isHomepageVisible: newVis,
                        });
                        setSelectedAsset({
                          ...selectedAsset,
                          isHomepageVisible: newVis,
                        });
                      }}
                    >
                      {selectedAsset.isHomepageVisible ? (
                        <>
                          <Check className="h-3.5 w-3.5 mr-1.5 text-accent-foreground shrink-0" />
                          <span>Featured on Homepage</span>
                        </>
                      ) : (
                        <>
                          <Plus className="h-3.5 w-3.5 mr-1.5 text-accent shrink-0" />
                          <span>Show on Homepage</span>
                        </>
                      )}
                    </Button>

                    <Button
                      size="sm"
                      variant="destructive"
                      className="text-xs gap-1 cursor-pointer"
                      onClick={() => {
                        const target = selectedAsset;
                        setSelectedAsset(null);
                        setAssetToDelete(target);
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete</span>
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* ========================================================================= */}
      {/* 4. MANAGE CATEGORIES MODAL (ADD, EDIT, REMOVE SAFELY WITHOUT DELETING PHOTOS) */}
      {/* ========================================================================= */}
      {isCategoryModalOpen && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm animate-in fade-in">
          <div className="relative max-w-xl w-full rounded-lg border border-border bg-card shadow-2xl overflow-hidden max-h-[88vh] flex flex-col">
            <div className="flex items-center justify-between p-4 sm:p-5 border-b border-border bg-muted/30">
              <div className="flex items-center gap-2.5">
                <div className="size-8 rounded bg-accent/20 border border-accent/40 flex items-center justify-center text-accent">
                  <Tags className="size-4" />
                </div>
                <div>
                  <h3 className="font-display text-base sm:text-lg text-foreground">
                    Manage Photo Categories
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Add, edit, or remove categories. Removing a category never deletes its photos.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsCategoryModalOpen(false);
                  setEditingCategoryId(null);
                  setDeletingCategory(null);
                }}
                className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
              >
                <X className="size-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
              {/* Add New Category Form */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const trimmed = newCategoryName.trim();
                  if (!trimmed) {
                    toast.error("Please enter a category name.");
                    return;
                  }
                  createCategoryMutation.mutate({ name: trimmed, label: trimmed });
                }}
                className="flex items-center gap-2"
              >
                <Input
                  placeholder="New category name (e.g. Penthouse Terrace)"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  className="text-xs h-9 bg-background flex-1"
                />
                <Button
                  type="submit"
                  disabled={createCategoryMutation.isPending || !newCategoryName.trim()}
                  className="bg-accent text-accent-foreground hover:bg-accent/90 h-9 px-3.5 text-xs gap-1.5 cursor-pointer shrink-0"
                >
                  <FolderPlus className="size-3.5" />
                  <span>{createCategoryMutation.isPending ? "Adding..." : "Add Category"}</span>
                </Button>
              </form>

              {/* One-Step Safe Remove Confirmation Box */}
              {deletingCategory && (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="size-7 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0 mt-0.5">
                      <AlertTriangle className="size-4" />
                    </div>
                    <div className="space-y-0.5 min-w-0">
                      <p className="font-semibold text-foreground text-[13px]">
                        Remove category "{deletingCategory.label || deletingCategory.name}"?
                      </p>
                      <p className="text-muted-foreground">
                        {(deletingCategory.photoCount ?? 0) > 0 ? (
                          <span className="font-medium text-emerald-700 dark:text-emerald-400">
                            {deletingCategory.photoCount} photo(s) in this category will NOT be deleted (kept in All Vault Photos).
                          </span>
                        ) : (
                          "No photos are in this category."
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 shrink-0">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setDeletingCategory(null)}
                      disabled={deleteCategoryMutation.isPending}
                      className="h-8 px-3 text-xs cursor-pointer"
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      disabled={deleteCategoryMutation.isPending}
                      onClick={() => deleteCategoryMutation.mutate(deletingCategory.id)}
                      className="h-8 px-3 text-xs gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="size-3.5" />
                      <span>
                        {deleteCategoryMutation.isPending ? "Removing..." : "Remove Category"}
                      </span>
                    </Button>
                  </div>
                </div>
              )}

              {/* Existing Categories List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground px-1">
                  <span>Active Categories ({managedCategories.length})</span>
                  <span>Renaming updates all matching photos automatically</span>
                </div>

                {managedCategories.length === 0 ? (
                  <div className="rounded border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                    No categories yet. Add one above — all existing photos remain safe under All Vault Photos.
                  </div>
                ) : (
                  <div className="divide-y divide-border rounded-md border border-border bg-background/50">
                    {managedCategories.map((cat: any) => {
                      const isEditing = editingCategoryId === cat.id;
                      const liveCount =
                        media?.filter(
                          (m: any) =>
                            (m.category || "").trim().toLowerCase() === cat.name.trim().toLowerCase(),
                        ).length ??
                        cat.photoCount ??
                        0;

                      return (
                        <div
                          key={cat.id || cat.name}
                          className="flex items-center justify-between gap-2 p-2.5 text-xs"
                        >
                          {isEditing ? (
                            <div className="flex items-center gap-2 flex-1">
                              <Input
                                value={editingCategoryValue}
                                onChange={(e) => setEditingCategoryValue(e.target.value)}
                                autoFocus
                                className="h-8 text-xs flex-1 bg-background"
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    const trimmed = editingCategoryValue.trim();
                                    if (!trimmed) return;
                                    updateCategoryMutation.mutate({
                                      id: cat.id,
                                      oldName: cat.name,
                                      name: trimmed,
                                    });
                                  } else if (e.key === "Escape") {
                                    setEditingCategoryId(null);
                                    setEditingCategoryValue("");
                                  }
                                }}
                              />
                              <Button
                                type="button"
                                size="sm"
                                disabled={
                                  updateCategoryMutation.isPending || !editingCategoryValue.trim()
                                }
                                onClick={() => {
                                  const trimmed = editingCategoryValue.trim();
                                  if (!trimmed) return;
                                  updateCategoryMutation.mutate({
                                    id: cat.id,
                                    oldName: cat.name,
                                    name: trimmed,
                                  });
                                }}
                                className="h-8 px-2.5 text-xs bg-accent text-accent-foreground cursor-pointer"
                              >
                                <Check className="size-3.5 mr-1" />
                                Save
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setEditingCategoryId(null);
                                  setEditingCategoryValue("");
                                }}
                                className="h-8 px-2 text-xs cursor-pointer"
                              >
                                Cancel
                              </Button>
                            </div>
                          ) : (
                            <>
                              <div className="flex items-center gap-2 min-w-0 flex-1">
                                <span className="font-medium text-foreground truncate">
                                  {cat.label || cat.name}
                                </span>
                                {cat.label && cat.label !== cat.name && (
                                  <span className="text-[10px] text-muted-foreground font-mono truncate">
                                    ({cat.name})
                                  </span>
                                )}
                                <Badge variant="secondary" className="text-[10px] font-mono shrink-0">
                                  {liveCount} {liveCount === 1 ? "photo" : "photos"}
                                </Badge>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  disabled={String(cat.id).startsWith("fallback-")}
                                  onClick={() => {
                                    setDeletingCategory(null);
                                    setEditingCategoryId(cat.id);
                                    setEditingCategoryValue(cat.label || cat.name);
                                  }}
                                  className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                                  title="Rename category"
                                >
                                  <Pencil className="size-3.5 mr-1" />
                                  Edit
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  disabled={String(cat.id).startsWith("fallback-")}
                                  onClick={() => {
                                    setEditingCategoryId(null);
                                    setDeletingCategory({ ...cat, photoCount: liveCount });
                                  }}
                                  className="h-7 px-2 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                                  title="Remove category without deleting photos"
                                >
                                  <Trash2 className="size-3.5 mr-1" />
                                  Remove
                                </Button>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="p-3.5 border-t border-border bg-muted/20 flex items-center justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setIsCategoryModalOpen(false);
                  setEditingCategoryId(null);
                  setDeletingCategory(null);
                }}
                className="text-xs cursor-pointer"
              >
                Done
              </Button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
