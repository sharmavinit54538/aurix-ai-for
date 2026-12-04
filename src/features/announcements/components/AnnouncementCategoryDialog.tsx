import { useState } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  useAnnouncementCategories,
  useCreateAnnouncementCategory,
  useDeleteAnnouncementCategory,
} from "@/features/announcements/hooks/useAnnouncements";
import { parseAnnouncementApiError } from "@/services/announcementsApi";

export function AnnouncementCategoryDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const categoriesQuery = useAnnouncementCategories(true, { enabled: open });
  const createMutation = useCreateAnnouncementCategory();
  const deleteMutation = useDeleteAnnouncementCategory();

  const [name, setName] = useState("");
  const [color, setColor] = useState("#2563EB");

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      toast.error("Category name must be at least 2 characters.");
      return;
    }
    try {
      await createMutation.mutateAsync({ name: trimmed, color });
      setName("");
      toast.success("Announcement category added.");
    } catch (err) {
      const parsed = parseAnnouncementApiError(err, "Failed to create category.");
      toast.error(parsed.message);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteMutation.mutateAsync(id);
      toast.success("Category updated.");
    } catch (err) {
      const parsed = parseAnnouncementApiError(err, "Failed to remove category.");
      toast.error(parsed.message);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Manage Announcement Categories</DialogTitle>
          <DialogDescription>
            Create tenant-specific announcement categories or deactivate unused categories.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleCreate} className="flex items-end gap-2 pt-2">
          <div className="flex-1 space-y-1">
            <Label htmlFor="new-cat-name" className="text-xs">New Category Name</Label>
            <Input
              id="new-cat-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Townhall Updates"
              disabled={createMutation.isPending}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="new-cat-color" className="text-xs">Color</Label>
            <Input
              id="new-cat-color"
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="h-9 w-14 p-1"
            />
          </div>
          <Button type="submit" disabled={createMutation.isPending} className="gap-1">
            {createMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            Add
          </Button>
        </form>

        <div className="space-y-2 pt-3">
          {(categoriesQuery.data ?? []).map((cat) => (
            <div
              key={cat.id}
              className="flex items-center justify-between rounded-lg border border-border/60 px-3 py-2 text-sm"
            >
              <div className="flex items-center gap-2">
                <span
                  className="h-3 w-3 rounded-full shrink-0"
                  style={{ backgroundColor: cat.color || "#2563EB" }}
                />
                <span className="font-medium">{cat.name}</span>
                {cat.is_system && (
                  <Badge variant="outline" className="text-[10px]">Default</Badge>
                )}
                {!cat.is_active && (
                  <Badge variant="secondary" className="text-[10px]">Inactive</Badge>
                )}
              </div>

              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-destructive"
                disabled={deleteMutation.isPending}
                onClick={() => void handleDelete(cat.id)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
