import { CircleCheckIcon, InfoIcon, Loader2Icon, OctagonXIcon, TriangleAlertIcon } from "lucide-react";
import { Toaster as Sonner, type ToasterProps } from "sonner";

type Props = ToasterProps & { closeButtonAriaLabel?: string };

const Toaster = ({ closeButtonAriaLabel, ...props }: Props) => {
  return (
    <Sonner
      className="toaster group"
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      style={
        {
          "--normal-bg": "rgb(26 20 18)",
          "--normal-text": "white",
          "--normal-border": "rgb(255 255 255 / 0.25)",
          "--border-radius": "4px",
          "--width": "min(48rem, calc(100vw - 2rem))",
        } as React.CSSProperties
      }
      // On a phone, a short message fits into the ink bar and covers nothing of the board.
      mobileOffset={{ top: "max(4px, env(safe-area-inset-top))", left: 4, right: 4 }}
      toastOptions={{
        closeButtonAriaLabel,
        classNames: {
          toast:
            "group/toast !w-fit !max-w-full !min-h-11 !gap-2.5 !px-3 !py-0.5 sm:!px-4 sm:!py-2 !shadow-[0_16px_40px_rgb(0_0_0/0.35)]",
          content: "!min-w-0 !gap-0",
          title: "!leading-5 !font-medium !text-white",
          icon: "!text-white",
          actionButton:
            "!h-8 !rounded-sm !border !border-white/40 !bg-transparent !px-3 !font-semibold !text-white hover:!bg-white/15 focus-visible:!shadow-[0_0_0_2px_white]",
          closeButton:
            "!static !order-last !ml-1 !h-8 !w-8 !shrink-0 !self-center !transform-none !border-0 !bg-transparent !text-white/80 hover:!bg-white/15 hover:!text-white focus-visible:!shadow-[0_0_0_2px_white]",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
