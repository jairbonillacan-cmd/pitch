import React from "react";
import "../public-surfaces.css";
import "../sofascore-kit.css";
import "../blog.css";

export default function LegalLayout({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element {
  return <>{children}</>;
}
