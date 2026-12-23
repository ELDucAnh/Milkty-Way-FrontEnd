import { Link, useLocation } from "react-router-dom";
import { sidebarPage } from "../shared/Sidebar";
import { canVisit, homePath } from "../../utils/auth";

const aliases: Record<string, string> = {
  "/production/planning": "/distribution/planning",
  "/purchases/purchases": "/purchases",
  "/invoices/invoices": "/invoices",
  "/expenses/expenses": "/expenses",
  "/suppliers/suppliers": "/suppliers",
  "/users/users": "/users",
  "/pages/profile": "/profile",
};

// Routes opened from a list, without their own sidebar entry.
const parents: Record<string, string> = {
  "/inventory/option-groups": "/inventory/products",
  "/inventory/price-lists": "/inventory/products",
  "/production/recipes/operations": "/production/recipes",
  "/sales/shifts/operations": "/sales/shifts",
  "/users/operations": "/users",
};

interface Props {
  groupTo?: string;
  label?: string;
  fallback?: string;
  parent?: { label: string; to: string };
}

export default function ManagementBreadcrumb({ label, fallback, parent, groupTo }: Props) {
  const { pathname } = useLocation();
  const raw = pathname.replace(/\/+$/, "");
  const path = aliases[raw] ?? raw;
  const page = sidebarPage(path);
  const source = path.startsWith("/inventory/products/") && !page
    ? "/inventory/products"
    : parents[path];
  const list = source ? sidebarPage(source) : undefined;
  const current = label || page?.label || fallback;
  if (!current) return null;

  const previous = list ? { label: list.label, to: source } : parent;
  const group = page?.group ?? list?.group;
  const groupLink = previous?.label === group ? previous?.to : groupTo;

  function segment(name: string, to?: string) {
    return <>
      <span className="sep" aria-hidden="true">/</span>
      {to && to !== path && canVisit(to) ? <Link to={to}>{name}</Link> : <span>{name}</span>}
    </>;
  }

  return (
    <nav className="breadcrumb" aria-label="Đường dẫn trang">
      <Link to={homePath()}>Trang chủ</Link>
      {group && segment(group, groupLink)}
      {previous?.label && previous.label !== group && previous.label !== current &&
        segment(previous.label, previous.to)}
      <span className="sep" aria-hidden="true">/</span>
      <span className="current" aria-current="page">{current}</span>
    </nav>
  );
}
