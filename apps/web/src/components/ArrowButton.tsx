import type { ButtonHTMLAttributes } from 'react';

const EASE = 'duration-300 ease-[cubic-bezier(0.4,0,0.2,1)]';

const LOOKS = {
  dash: 'bg-dash-accent px-3.5 py-[11px] text-[16px] font-thin tracking-[0.04em]',
  ink: 'bg-ink px-6 py-2.5 text-[0.84375rem]',
};

type ArrowButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** Color and size. `dash`: the dashboard's. `ink`: the interview's. */
  look?: keyof typeof LOOKS;
};

/**
 * A dark pill button: on hover it dims a touch and lengthens as an arrow slides in from past its right
 * edge; pressing shrinks it slightly. With reduced motion the arrow stays out.
 */
function ArrowButton({ children, className = '', look = 'dash', ...props }: ArrowButtonProps) {
  return (
    <button
      {...props}
      className={`group inline-flex items-center justify-center overflow-hidden rounded-full ${LOOKS[look]} whitespace-nowrap text-white transition-[opacity,transform] ${EASE} hover:opacity-90 active:scale-[0.98] ${className}`}
    >
      <span className="block">{children}</span>
      <span
        aria-hidden="true"
        className={`flex w-0 shrink-0 transition-[width] ${EASE} group-hover:w-8 group-focus-visible:w-8 motion-reduce:w-8 motion-reduce:transition-none`}
      >
        <svg
          viewBox="0 0 30 24"
          fill="none"
          className={`ml-[9px] h-[18px] w-[23px] shrink-0 translate-x-[26px] transition-transform ${EASE} group-hover:translate-x-[2.5px] group-focus-visible:translate-x-[2.5px] motion-reduce:translate-x-[2.5px] motion-reduce:transition-none`}
        >
          <path
            d="M3 12h24M21 6l6 6-6 6"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    </button>
  );
}

export default ArrowButton;
