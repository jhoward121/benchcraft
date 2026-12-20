import { useAppSelector } from '../../hooks/useAppSelector';

export default function GridfinityPlatform({
  data,
}: {
  data: any;
}) {
  const gridfinityData = useAppSelector((state) => state.gridfinity);

  return (
    <div className="space-y-6">
      <div className="p-6 border border-amber-200 bg-amber-50 rounded-xl shadow-sm">
        <h2 className="text-xl font-semibold text-amber-800">
          Gridfinity Platform
        </h2>
        <p className="text-gray-600 text-sm mt-2">
          This is the Gridfinity Platform where you can view and manage your Gridfinity tools and components.
        </p>
        <div className="mt-4">
          <div className="prose prose-sm max-w-none">
            {data?.items?.map((item, index) => (
              <div key={index} className="border-b border-amber-200/30 pb-3 mt-3">
                <h3 className="font-medium text-amber-700">{item.name}</h3>
                <p className="text-gray-600 text-sm">{item.description || 'No description available'}</p>
                <span className="inline-block bg-amber-100 px-2 py-1 rounded-sm text-amber-800 text-xs mt-1">
                  {item.category}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}