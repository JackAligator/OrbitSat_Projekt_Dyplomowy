"use client";

import { motion, type HTMLMotionProps } from "framer-motion";

type Props = {
  // opóźnienie w sekundach (np. 0.2)
  delay?: number;
  //przesunięcie startowe po osi Y (px) – np. 12 
  y?: number;
  // czas trwania animacji (s) – np. 0.6 
  duration?: number;
  //uruchamiaj tylko przy pierwszym wejściu w viewport
  once?: boolean;
} & HTMLMotionProps<"div">;

export default function FadeIn({
  delay = 0,
  y = 12,
  duration = 0.6,
  once = true,
  children,
  ...rest
}: Props) {
  return (
    <motion.div
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once, amount: 0.3 }}
      transition={{ duration, ease: "easeOut", delay }}
      {...rest}
    >
      {children}
    </motion.div>
  );
}
