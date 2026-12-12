import { Download, Plus, Upload } from "lucide-react";

const ActionsBar = ({ onCreateClick, onFileChange, onExportClick }) => (
  <div className="flex flex-wrap items-center gap-1.5 md:gap-2 w-full md:w-auto">
    {onCreateClick && (
    <button
      onClick={onCreateClick}
      title="New order (or press N on any page)"
      className="flex flex-1 md:flex-none items-center justify-center gap-1 px-2.5 md:px-4 py-2 min-h-[44px] md:min-h-0 text-sm md:text-base whitespace-nowrap bg-orange-700 text-white rounded-md shadow hover:bg-orange-800 transition"
    >
      <Plus size={20} /> Create Order
    </button>
    )}

    {onFileChange && (
    <label className="flex flex-1 md:flex-none items-center justify-center gap-1 cursor-pointer px-2.5 md:px-4 py-2 min-h-[44px] md:min-h-0 text-sm md:text-base whitespace-nowrap bg-orange-700 text-white rounded-md shadow hover:bg-orange-800 transition">
      <Upload size={20} /> <span><span className="sr-only md:not-sr-only">Bulk </span>Upload</span>
      <input
        type="file"
        accept=".xlsx, .xls, .csv"
        onChange={onFileChange}
        className="hidden"
      />
    </label>
    )}

    {onExportClick && (
      <button
        onClick={onExportClick}
        className="flex flex-1 md:flex-none items-center justify-center gap-1 px-2.5 md:px-4 py-2 min-h-[44px] md:min-h-0 text-sm md:text-base whitespace-nowrap bg-white text-stone-800 border border-stone-300 rounded-md shadow-sm hover:bg-stone-100 transition"
      >
        <Download size={20} /> Export
      </button>
    )}
  </div>
);

export default ActionsBar;
