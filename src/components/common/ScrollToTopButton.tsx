import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";

function pageScroller() {
  let element = document.querySelector<HTMLElement>("#main-wrapper main");
  while (element && element !== document.body) {
    if (/(auto|scroll)/.test(getComputedStyle(element).overflowY) &&
        element.scrollHeight > element.clientHeight + 1) return element;
    element = element.parentElement;
  }
  return document.scrollingElement;
}

export default function ScrollToTopButton() {
  const { pathname } = useLocation();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let frame = 0;
    function update() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setVisible((pageScroller()?.scrollTop ?? 0) > 360));
    }
    update();
    document.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [pathname]);

  if (!visible) return null;
  return (
    <button
      type="button" className="btn btn-primary" aria-label="Về đầu trang" title="Về đầu trang"
      style={{ position: "fixed", right: 20, bottom: 24, width: 42, height: 42, padding: 0,
        borderRadius: 12, zIndex: 35, display: "grid", placeItems: "center" }}
      onClick={() => pageScroller()?.scrollTo({
        top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      })}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 19V5m-7 7 7-7 7 7" />
      </svg>
    </button>
  );
}
