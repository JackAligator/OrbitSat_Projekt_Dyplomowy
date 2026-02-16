"use client";
import { motion } from "framer-motion";
import type { PropsWithChildren } from "react";

export function Stagger({ children }: PropsWithChildren) {
  return (
    <motion.div
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, amount: 0.25 }}
      variants={{ hidden: {}, show: { transition: { staggerChildren: 0.08 } } }}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({ children }: PropsWithChildren) {
  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y: 10 },
        show:   { opacity: 1, y: 0, transition: { ease: "easeOut", duration: 0.45 } }
      }}
    >
      {children}
    </motion.div>
  );
}
