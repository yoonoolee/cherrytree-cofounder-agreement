import { useId } from 'react';

/** The Cherrytree mark: a pair of cherries (two cofounders, one agreement) on stems that meet off to
 *  the right, the back cherry cut by the front one. Each cherry is drawn with its own stem, so the
 *  landing intro can bring them in one at a time. */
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
        {/* The front cherry plus the gap between them. */}
        <circle className="logo-mark-cut" cx={71} cy={50} r={30} fill="black" />
      </mask>
      <g className="logo-mark-left">
        <circle cx={29} cy={50} r={22} fill="currentColor" mask={`url(#${maskId})`} />
        <path
          d="M29 28 Q42 8 70 4"
          fill="none"
          stroke="currentColor"
          strokeWidth={5}
          strokeLinecap="round"
        />
      </g>
      <circle className="logo-mark-front" cx={71} cy={50} r={22} fill="currentColor" />
      {/* Drawn from where the stems meet down to the front cherry. */}
      <path
        className="logo-mark-stem"
        d="M70 4 Q73 14 71 28"
        pathLength={1}
        fill="none"
        stroke="currentColor"
        strokeWidth={5}
        strokeLinecap="round"
      />
    </svg>
  );
}

export default LogoMark;
