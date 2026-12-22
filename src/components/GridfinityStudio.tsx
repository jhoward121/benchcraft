import { useEffect, useState } from 'react';
import { Loader2, Plus } from 'lucide-react';
import type { GridfinityItem } from '../hooks';
import { GridfinityPlatform } from './GridfinityPlatform';

export interface GridfinityStudioData {
  items: GridfinityItem[];
  error?: string;
}

export interface GridfinityStudioProps {
  data: GridfinityStudioData | null;
  onBack: () => void;
}

export function GridfinityStudio({ data, onBack }: GridfinityStudioProps) {
  const [isInitialized, setIsInitialized] = useState(false);

  useEffect(() => {
    // Brief initialization delay for a smooth loading transition
    const timer = setTimeout(() => setIsInitialized(true), 300);
    return () => clearTimeout(timer);
  }, []);

  if (!isInitialized) {
    return (
      <div className="flex flex-col items-center justify-center h-screen">
        <Loader2 className="h-12 w-12 animate-spin text-amber-400" />
        <div className="text-xl text-amber-600 mt-4">Loading Gridfinity Studio...</div>
      </div>
    );
  }

  if (data?.error) {
    return (
      <div className="p-8">
        <div className="text-amber-500">Error loading Gridfinity: {data.error}</div>
      </div>
    );
  }

  const hasItems = (data?.items?.length ?? 0) > 0;

  return (
    <div className="p-8">
      <div className="mb-6 space-y-6">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 px-4 py-2 border border-amber-300 bg-amber-50 text-amber-700 text-sm font-medium rounded-md hover:bg-amber-100 transition-colors cursor-pointer"
        >
          <span aria-hidden="true">&larr;</span>
          Back to Tools
        </button>

        {hasItems ? (
          <GridfinityPlatform data={data} />
        ) : (
          <div className="text-center">
            <div className="text-amber-500 text-2xl mb-4 inline-flex items-center gap-2">
              <Plus className="h-6 w-6" />
              Gridfinity Studio
            </div>
            <p className="text-gray-600">
              No Gridfinity items found. Try adding some Gridfinity tools or components.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export default GridfinityStudio;
