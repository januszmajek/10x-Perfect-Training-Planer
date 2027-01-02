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
          "--normal-bg": "var(--foreground)",
          "--normal-text": "var(--background)",
          "--normal-border": "transparent",
          "--border-radius": "0.75rem",
          "--width": "min(48rem, calc(100vw - 2rem))",
        } as React.CSSProperties
      }
      toastOptions={{
        closeButtonAriaLabel,
        classNames: {
          toast:
            "group/toast !w-fit !max-w-full !gap-3 !px-4 !py-3.5 !rounded-2xl ![font-family:inherit] !shadow-[0_12px_32px_rgb(0_0_0/0.22)]",
          content: "!min-w-0 !gap-0",
          title: "!leading-5 !font-medium !text-background",
          icon: "!text-background",
          actionButton:
            "!h-8 !rounded-lg !bg-background/15 !px-3 !font-semibold !text-background hover:!bg-background/25 focus-visible:!shadow-[0_0_0_2px_var(--background)]",
          closeButton:
            "!static !order-last !ml-1 !h-8 !w-8 !shrink-0 !self-center !transform-none !border-0 !bg-transparent !text-background/70 hover:!bg-background/15 hover:!text-background focus-visible:!shadow-[0_0_0_2px_var(--background)]",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
