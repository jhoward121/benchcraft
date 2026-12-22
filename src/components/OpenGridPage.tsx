import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { GridfinityStudio, type GridfinityStudioData } from './GridfinityStudio';
import { api } from '../lib/api';

export default function OpenGridPage() {
  const [isLoaded, setIsLoaded] = useState(false);
  const [gridfinityData, setGridfinityData] = useState<GridfinityStudioData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const loadData = async () => {
      try {
        // Fetch Gridfinity items from the content feed
        const res = await api.getContent({ q: 'gridfinity' });
        if (!active) return;
        const items = res.items.map((item) => ({
          id: item.id,
          name: item.title,
          description: item.summary || item.excerpt || '',
          category: item.keywords?.[0] ?? 'Tools',
        }));
        setGridfinityData({ items });
        setIsLoaded(true);
      } catch {
        if (active) setError('Failed to load Gridfinity data');
      }
    };
    void loadData();
    return () => {
      active = false;
    };
  }, []);

  if (error) {
    return (
      <div className="p-8">
        <div className="text-amber-500">Error loading Gridfinity: {error}</div>
      </div>
    );
  }

  if (!isLoaded) {
    return (
      <div className="flex flex-col items-center justify-center h-screen">
        <Loader2 className="h-12 w-12 animate-spin text-amber-400" />
        <div className="text-xl text-amber-600 mt-4">Loading Gridfinity Studio...</div>
      </div>
    );
  }

  return <GridfinityStudio data={gridfinityData} onBack={() => window.history.back()} />;
}
