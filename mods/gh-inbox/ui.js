import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { settings } from "herdr";

export const icon = (name) => `mods/gh-inbox/${name}.svg`;

export const tint = (color, alpha = "24") => (/^#[0-9a-f]{6}$/i.test(color || "") ? color + alpha : color);

export function pill(t, { label, color, symbol, code = false }) {
  return h_flex().h(20).px(7).gap(4).flex_none().items_center().rounded(6).text_size(11)
    .bg(color ? tint(color) : tint(t.foreground, "1a")).text_color(color || t.muted)
    .when(code, (e) => e.font_family(settings().font_family ?? "JetBrains Mono"))
    .when(Boolean(symbol), (e) => e.child(svg(icon(symbol)).size(11).flex_none()))
    .child(div().truncate().child(label));
}

export function section(t, id, label, count, color, folded, onClick) {
  return h_flex().id(id).flex_none().w_full().px(14).pt(14).pb(4).gap(8).items_center().cursor_pointer()
    .on_click(onClick)
    .child(div().w(8).flex_none().text_size(9).text_color(t.dim).child(folded ? "▸" : "▾"))
    .child(div().flex_none().text_size(11).font_semibold().text_color(color).child(label.toUpperCase()))
    .child(div().flex_none().text_size(11).text_color(t.dim).child(String(count)))
    .child(div().flex_1().min_w(8).h(1).bg(t.border));
}

export function tab(t, id, label, count, active, onClick) {
  return h_flex().id(id).h(28).px(12).gap(6).items_center().rounded(8).text_size(12).cursor_pointer()
    .bg(active ? t.raised : t.background).border_1().border_color(active ? t.border : t.background)
    .text_color(active ? t.foreground : t.muted).hover((s) => s.bg(active ? t.raised : t.hover))
    .on_click((_e, cx) => onClick(cx))
    .child(label)
    .when(count != null, (e) => e.child(div().h(16).px(6).rounded(8).flex().items_center().text_size(10).bg(t.hover).text_color(t.dim).child(String(count))));
}
