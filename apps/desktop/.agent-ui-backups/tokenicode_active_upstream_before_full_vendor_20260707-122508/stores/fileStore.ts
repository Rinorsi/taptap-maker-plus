export interface FileNode {
  name: string;
  path: string;
  is_dir: boolean;
  children: FileNode[] | null;
}

export interface RecentProject {
  name: string;
  path: string;
  shortPath: string;
  lastUsed: number;
}

interface FileState {
  selectedFile: string | null;
  directoryMissing: boolean;
  recentProjects: RecentProject[];
  fetchRecentProjects: () => Promise<void>;
  selectFile: (path: string) => Promise<void>;
  revealPath: (path: string) => void;
  closePreview: () => void;
}

let fileSnapshot: FileState = {
  selectedFile: null,
  directoryMissing: false,
  recentProjects: [],
  fetchRecentProjects: async () => undefined,
  selectFile: async () => undefined,
  revealPath: () => undefined,
  closePreview: () => undefined,
};

export function installFileStoreBridge(nextSnapshot: Partial<FileState>) {
  fileSnapshot = { ...fileSnapshot, ...nextSnapshot };
}

export const useFileStore = Object.assign(
  function useFileStore<T>(selector: (state: FileState) => T): T {
    return selector(fileSnapshot);
  },
  {
    getState(): FileState {
      return fileSnapshot;
    },
  },
);
