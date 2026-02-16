import type { HTMLAttributes, ReactNode, TdHTMLAttributes, ThHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

/** Tables stay tables on wide screens and collapse to stacked rows below 640px (use data-label on cells). */
export function Table({ className, children, ...p }: HTMLAttributes<HTMLTableElement>) {
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface">
      <table className={cn('w-full border-collapse text-left text-sm max-sm:block', className)} {...p}>{children}</table>
    </div>
  )
}
export const THead = ({ children }: { children: ReactNode }) => <thead className="border-b border-line bg-surface-2/60 text-[13px] text-muted max-sm:hidden">{children}</thead>
export const TBody = ({ children }: { children: ReactNode }) => <tbody className="divide-y divide-line max-sm:block">{children}</tbody>
export const Tr = ({ className, ...p }: HTMLAttributes<HTMLTableRowElement>) => <tr className={cn('align-middle max-sm:block max-sm:space-y-1 max-sm:p-4', className)} {...p} />
export const Th = ({ className, ...p }: ThHTMLAttributes<HTMLTableCellElement>) => <th scope="col" className={cn('px-4 py-2.5 font-medium', className)} {...p} />
export function Td({ className, label, ...p }: TdHTMLAttributes<HTMLTableCellElement> & { label?: string }) {
  return <td data-label={label} className={cn('px-4 py-3 max-sm:block max-sm:p-0 max-sm:before:mr-2 max-sm:before:text-[13px] max-sm:before:text-muted max-sm:before:content-[attr(data-label)]', className)} {...p} />
}
