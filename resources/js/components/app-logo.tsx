import type { HTMLAttributes } from 'react';

interface AppLogoProps extends HTMLAttributes<HTMLDivElement> {
    className?: string;
}

export default function AppLogo({ className = '', ...props }: AppLogoProps) {
    return (
        <div className={`flex items-center select-none ${className}`} {...props}>
            {/* Tampilan ketika TIDAK di-minimize (expanded): logobaraya.png */}
            <img
                src="/logobaraya.png"
                alt="Baraya News"
                className="h-10 w-auto max-w-[170px] object-contain group-data-[collapsible=icon]:hidden transition-all duration-200"
            />

            {/* Tampilan ketika DI-MINIMIZE (collapsed): logoB.png */}
            <img
                src="/logoB.png"
                alt="Baraya News"
                className="hidden size-8 object-contain group-data-[collapsible=icon]:block transition-all duration-200 shrink-0 mx-auto"
            />
        </div>
    );
}
