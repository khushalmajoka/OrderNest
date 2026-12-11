import { useState } from "react";
import BirdArt from "../../helper/BirdArt";
import { HELPERS, getCalm, getHelper, setCalm, setHelper } from "../../helper/choice";

// Choose the helper bird, or none. Changes at once, for this person on this device.
const HelperCard = () => {
  const [chosen, setChosen] = useState(getHelper);
  const [quiet, setQuiet] = useState(getCalm);

  return (
    <div className="bg-white p-4 sm:p-5 rounded-xl shadow border border-stone-200">
      <h2 className="text-lg font-semibold text-gray-800">Helper bird</h2>
      <p className="text-sm text-gray-600 mt-1 mb-3">
        A little bird that stays in the bottom corner and points at a box when something looks wrong. This choice is only
        yours, on this phone or computer.
      </p>
      <div role="radiogroup" aria-label="Helper bird" className="space-y-2">
        {HELPERS.map((h) => (
          <label
            key={h.id}
            className={`flex items-center gap-3 rounded-lg border p-3 min-h-[44px] cursor-pointer ${
              chosen === h.id ? "border-orange-500 bg-orange-50" : "border-gray-200"
            }`}
          >
            <input
              type="radio"
              name="helper"
              value={h.id}
              checked={chosen === h.id}
              onChange={() => {
                setChosen(h.id);
                setHelper(h.id);
              }}
              className="accent-orange-600"
            />
            {h.id !== "off" && (
              <span className="w-12 h-12 shrink-0">
                <BirdArt kind={h.id} />
              </span>
            )}
            <span>
              <span className="block text-sm font-medium text-gray-900">{h.label}</span>
              <span className="block text-xs text-gray-600">{h.note}</span>
            </span>
          </label>
        ))}
      </div>
      {chosen !== "off" && (
        <label className="mt-3 grid grid-cols-[auto_1fr] items-start content-center gap-x-3 min-h-[44px] cursor-pointer">
          <input
            type="checkbox"
            checked={quiet}
            onChange={(e) => {
              setQuiet(e.target.checked);
              setCalm(e.target.checked);
            }}
            className="row-span-2 mt-1 accent-orange-600"
          />
          <span className="block text-sm font-medium text-gray-900">Calm</span>
          <span className="block text-xs text-gray-600">It never walks or plays about. It only helps when you tap it or something looks wrong.</span>
        </label>
      )}
    </div>
  );
};

export default HelperCard;
