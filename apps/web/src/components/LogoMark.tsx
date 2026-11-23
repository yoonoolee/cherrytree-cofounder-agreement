import { useId } from 'react';

/** The Cherrytree mark: two overlapping circles (two cofounders, one agreement), the back one cut by the front. */
function LogoMark({ size = 28, className }: { size?: number; className?: string }) {
  const maskId = useId();
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      role="img"
      aria-label="Cherrytree"
      className={className}
    >
      <mask id={maskId}>
        <rect width={100} height={100} fill="white" />
        {/* The front circle plus the gap between them. */}
        <circle cx={69} cy={50} r={28} fill="black" />
      </mask>
      <circle cx={31} cy={50} r={22} fill="currentColor" mask={`url(#${maskId})`} />
      <circle cx={69} cy={50} r={22} fill="currentColor" />
    </svg>
  );
}

export default LogoMark;
