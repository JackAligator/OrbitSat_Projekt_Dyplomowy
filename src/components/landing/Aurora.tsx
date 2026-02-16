//src/components/landing/Aurora.tsx

"use client";
import React from "react";

type Props = {
  className?: string;
  style?: React.CSSProperties;
};

export default function Aurora({ className = "", style }: Props) {
  return <div aria-hidden className={`aurora ${className}`} style={style} />;
}
