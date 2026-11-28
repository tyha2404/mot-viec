// Shown in place of a page whose data could not be read.
export function LoadError({ text, retry }: { text: string; retry: () => void }) {
  return (
    <section className="load-error" role="alert">
      <p>Chưa tải được dữ liệu.</p>
      <p className="small muted">{text}</p>
      <button className="btn" onClick={retry}>
        Thử lại
      </button>
    </section>
  );
}
