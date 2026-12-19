import type { Viewport } from "next";

// The Creator Studio is an app, not a page: it takes the whole screen, in the light studio theme.
export const viewport: Viewport = {
  themeColor: "#f1ece1",
  colorScheme: "light",
};

export default function StudioLayout({ children }: LayoutProps<"/">) {
  return <div className="fixed inset-0 bg-cs-bg">{children}</div>;
}
