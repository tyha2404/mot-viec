import { btn, cn } from "../ui";

// Shown in place of a page whose data could not be read.
export function LoadError({ text, retry }: { text: string; retry: () => void }) {
  return (
    <section className="grid justify-items-start gap-1.5 max-w-[32em] my-10" role="alert">
      <p className="text-big font-semibold">Chưa tải được dữ liệu.</p>
      <p className="text-small text-muted">{text}</p>
      <button className={cn(btn(), "mt-2.5")} onClick={retry}>
        Thử lại
      </button>
    </section>
  );
}
