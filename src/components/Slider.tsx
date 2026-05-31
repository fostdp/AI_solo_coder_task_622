interface Props {
  label: string
  value: number
  min: number
  max: number
  step?: number
  unit?: string
  onChange: (v: number) => void
}

export default function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  unit,
  onChange,
}: Props) {
  return (
    <label className="block select-none">
      <div className="flex items-center justify-between text-sm text-slate-300 mb-1">
        <span>{label}</span>
        <span className="font-mono text-amber-300">
          {value}
          {unit ? ` ${unit}` : ''}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-amber-500"
      />
      <div className="flex justify-between text-[10px] text-slate-500 mt-0.5">
        <span>{min}</span>
        <span>{max}</span>
      </div>
    </label>
  )
}
