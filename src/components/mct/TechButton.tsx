"use client";

import { cn } from "@/lib/utils";
import { type ButtonHTMLAttributes, forwardRef } from "react";
import { Button } from "@/components/ui/button";

export interface TechButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: "primary" | "secondary" | "destructive" | "ghost";
    isLoading?: boolean;
}

const TechButton = forwardRef<HTMLButtonElement, TechButtonProps>(
    ({ className, children, variant = "primary", isLoading, disabled, ...props }, ref) => {
        const base = "font-mono uppercase tracking-widest transition-all duration-300 relative overflow-hidden group";
        const variants = {
            primary: "bg-cyan-600 hover:bg-cyan-500 text-white shadow-[0_0_20px_rgba(6,182,212,0.15)] border border-cyan-400/30 hover:shadow-[0_0_30px_rgba(6,182,212,0.3)] hover:border-cyan-400/60",
            secondary: "bg-[#152030] hover:bg-[#1f2d40] text-gray-300 hover:text-white border border-white/10 hover:border-white/30",
            destructive: "bg-red-950/40 hover:bg-red-900/40 text-red-200 hover:text-red-100 border border-red-500/30 hover:border-red-500/60 shadow-[0_0_15px_rgba(239,68,68,0.1)]",
            ghost: "bg-transparent text-gray-500 hover:text-white border-none shadow-none"
        };
        const sizes = "h-14 px-8 py-2 text-sm md:text-base";

        return (
            <Button
                ref={ref}
                className={cn(base, sizes, variants[variant], className)}
                disabled={disabled || isLoading}
                {...props}
            >
                <span className="relative z-10 flex items-center justify-center gap-2">
                    {isLoading && <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
                    {children}
                </span>
                {variant === "primary" && (
                    <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/10 to-transparent translate-x-[-100%] group-hover:translate-x-[100%] transition-transform duration-700 ease-in-out" />
                )}
            </Button>
        );
    }
);

TechButton.displayName = "TechButton";

export default TechButton;
