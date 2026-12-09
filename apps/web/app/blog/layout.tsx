import React from "react";
import "../public-surfaces.css";
import "../blog.css";

export default function BlogLayout({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element {
  return <>{children}</>;
}
