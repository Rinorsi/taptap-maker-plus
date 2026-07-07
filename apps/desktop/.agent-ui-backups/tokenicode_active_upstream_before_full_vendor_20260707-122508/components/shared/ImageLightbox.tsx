import { create } from "zustand";

interface LightboxState {
  isOpen: boolean;
  imageSrc: string | null;
  filePath: string | null;
  alt: string;
  open: (src: string, filePath?: string, alt?: string) => void;
  openFile: (path: string, alt?: string) => void;
  close: () => void;
}

export const useLightboxStore = create<LightboxState>()((set) => ({
  isOpen: false,
  imageSrc: null,
  filePath: null,
  alt: "",
  open: (src, filePath, alt) => set({ isOpen: true, imageSrc: src, filePath: filePath || null, alt: alt || "" }),
  openFile: (path, alt) => set({ isOpen: true, imageSrc: path, filePath: path, alt: alt || "" }),
  close: () => set({ isOpen: false, imageSrc: null, filePath: null, alt: "" }),
}));

export function ImageLightbox() {
  const isOpen = useLightboxStore((s) => s.isOpen);
  const imageSrc = useLightboxStore((s) => s.imageSrc);
  const alt = useLightboxStore((s) => s.alt);
  const close = useLightboxStore((s) => s.close);
  if (!isOpen || !imageSrc) return null;
  return (
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/80 backdrop-blur-sm animate-fade-in cursor-zoom-out" onClick={close}>
      <button onClick={close} className="absolute top-4 right-4 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-smooth z-10">
        <svg width="20" height="20" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 4l6 6M10 4l-6 6" /></svg>
      </button>
      <img src={imageSrc} alt={alt} className="max-w-[90vw] max-h-[90vh] object-contain rounded-lg shadow-2xl cursor-default" onClick={(e) => e.stopPropagation()} draggable={false} />
      {alt ? <div className="absolute bottom-6 left-1/2 -translate-x-1/2 px-4 py-2 rounded-lg bg-black/60 text-white/80 text-xs max-w-[80vw] truncate">{alt}</div> : null}
    </div>
  );
}
