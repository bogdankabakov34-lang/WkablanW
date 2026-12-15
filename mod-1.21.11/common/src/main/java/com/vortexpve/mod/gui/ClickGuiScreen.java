package com.vortexpve.mod.gui;

import com.vortexpve.mod.VortexClient;
import com.vortexpve.mod.VortexConstants;
import com.vortexpve.mod.module.Category;
import com.vortexpve.mod.module.ModuleManager;
import com.vortexpve.mod.module.PvEModule;
import com.vortexpve.mod.settings.BoolSetting;
import com.vortexpve.mod.settings.DoubleSetting;
import com.vortexpve.mod.settings.ModeSetting;
import com.vortexpve.mod.settings.Setting;
import com.vortexpve.mod.util.PlayerUtil;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;
import org.lwjgl.glfw.GLFW;

import java.util.ArrayList;
import java.util.List;

public class ClickGuiScreen extends Screen {
    private static final int TOP_BAR_H = 34;
    private static final int BOTTOM_BAR_H = 22;
    private static final int MODULE_H = 20;
    private static final int SETTING_H = 18;
    private static final int SLIDER_H = 24;

    private record PresetBtn(String id, String label, int color, int x, int y, int w, int h) {}
    private record SliderZone(DoubleSetting setting, int x, int y, int w, int h) {}

    private final long openedAtMs = System.currentTimeMillis();
    private int scrollOffset = 0;
    private PvEModule listeningKeyModule = null;
    private DoubleSetting draggingSlider = null;
    private int draggingSliderX = 0;
    private int draggingSliderW = 1;
    private String hoveredHint = "ЛКМ по функции: Вкл/Выкл  |  ПКМ по функции: Открыть настройки и ползунки  |  ESC или RShift / F6: Закрыть";

    private final List<PresetBtn> presetButtons = new ArrayList<>();
    private final List<SliderZone> sliderZones = new ArrayList<>();
    private int closeBtnX, closeBtnY, closeBtnW, closeBtnH;

    public ClickGuiScreen() {
        super(Component.literal("VortexPvE Menu"));
    }

    @Override
    public boolean isPauseScreen() {
        return false;
    }

    @Override
    public void onClose() {
        VortexClient.saveConfig();
        Minecraft mc = this.minecraft != null ? this.minecraft : Minecraft.getInstance();
        if (mc != null) {
            mc.setScreen(null);
        }
    }

    @Override
    public void renderBackground(GuiGraphics gg, int mouseX, int mouseY, float partialTick) {
        // Clean semi-transparent dark gradient without calling super (avoids 1.21 blur-once crash!)
        gg.fillGradient(0, 0, this.width, this.height, 0x99060A16, 0xB8090E1D);
    }

    @Override
    public void render(GuiGraphics gg, int mouseX, int mouseY, float partialTick) {
        if (this.font == null) {
            Minecraft mc = Minecraft.getInstance();
            if (mc == null || mc.font == null) return;
            this.font = mc.font;
        }
        hoveredHint = "ЛКМ: Вкл/Выкл  |  ПКМ: Настройки и бинды  |  Колесо: Прокрутка  |  ESC / RShift / F6: Закрыть";
        presetButtons.clear();
        sliderZones.clear();

        ModuleManager mm = VortexClient.getModules();
        int activeCount = mm.getEnabled().size();

        // 1. Top Command Header Bar
        gg.fill(0, 0, this.width, TOP_BAR_H, 0xF20B1122);
        gg.fill(0, TOP_BAR_H - 1, this.width, TOP_BAR_H, 0xAA38BDF8);

        String logo = "⚡ VORTEX PvE";
        gg.drawString(this.font, logo, 12, 8, 0xFF38BDF8, true);
        gg.drawString(this.font, "MC 1.21.11 · Активно: " + activeCount + "/" + mm.getAll().size(), 12, 20, 0xFF94A3B8, true);

        // Quick PvE Presets in Header
        String[][] presets = {
            {"mob_farm", "Моб-ферма", "0xFFFF5E7E"},
            {"diamond_mine", "Шахта", "0xFF38BDF8"},
            {"auto_farm", "Ферма", "0xFFFBBF24"},
            {"auto_fish", "Рыбалка", "0xFF34D399"},
            {"all_pve", "Всё PvE", "0xFFA855F7"},
            {"off", "Выкл всё", "0xFF94A3B8"}
        };

        closeBtnW = 56;
        closeBtnH = 18;
        closeBtnX = this.width - closeBtnW - 10;
        closeBtnY = 8;

        int px = Math.max(152, this.font.width("MC 1.21.11 · Активно: 21/21") + 24);
        for (String[] p : presets) {
            int pw = this.font.width(p[1]) + 12;
            if (px + pw > closeBtnX - 8) break;
            int col = (int) Long.parseLong(p[2].substring(2), 16);
            boolean hov = inside(mouseX, mouseY, px, 8, pw, 18);
            gg.fill(px, 8, px + pw, 26, hov ? 0xEE1E2D4A : 0xCC121B30);
            VortexHudRenderer.drawBorder(gg, px, 8, pw, 18, hov ? col : 0x88334155);
            gg.drawString(this.font, p[1], px + 6, 13, hov ? 0xFFFFFFFF : col, true);
            presetButtons.add(new PresetBtn(p[0], p[1], col, px, 8, pw, 18));
            if (hov) hoveredHint = "Быстрый пресет: включить профиль «" + p[1] + "»";
            px += pw + 5;
        }

        // Close Button
        boolean closeHov = inside(mouseX, mouseY, closeBtnX, closeBtnY, closeBtnW, closeBtnH);
        gg.fill(closeBtnX, closeBtnY, closeBtnX + closeBtnW, closeBtnY + closeBtnH, closeHov ? 0xEE7F1D1D : 0xCC1E293B);
        VortexHudRenderer.drawBorder(gg, closeBtnX, closeBtnY, closeBtnW, closeBtnH, closeHov ? 0xFFFF5E7E : 0x88475569);
        gg.drawCenteredString(this.font, "Закрыть", closeBtnX + closeBtnW / 2, closeBtnY + 5, 0xFFF8FAFC);

        // 2. Five Category Columns
        Category[] cats = Category.values();
        int pad = 8;
        int gap = 7;
        int usableW = this.width - pad * 2;
        int colW = Math.max(96, (usableW - gap * (cats.length - 1)) / cats.length);
        int contentTop = TOP_BAR_H + 8;
        int contentBottom = this.height - BOTTOM_BAR_H - 6;

        gg.enableScissor(0, contentTop, this.width, contentBottom);

        for (int cIdx = 0; cIdx < cats.length; cIdx++) {
            Category cat = cats[cIdx];
            int colX = pad + cIdx * (colW + gap);
            int curY = contentTop - scrollOffset;

            List<PvEModule> mods = mm.getByCategory(cat);
            int colH = computeColumnHeight(mods);

            // Column Background Container
            gg.fill(colX, curY, colX + colW, curY + colH, VortexConstants.COLOR_PANEL);
            VortexHudRenderer.drawBorder(gg, colX, curY, colW, colH, VortexConstants.COLOR_BORDER);

            // Category Header
            gg.fill(colX, curY, colX + colW, curY + 22, VortexConstants.COLOR_HEADER);
            gg.fill(colX, curY, colX + colW, curY + 2, cat.getAccentColor());
            gg.drawString(this.font, trimToWidth(cat.getTitle(), colW - 14), colX + 6, curY + 7, cat.getAccentColor(), true);
            curY += 23;

            for (PvEModule m : mods) {
                boolean hov = inside(mouseX, mouseY, colX + 1, curY, colW - 2, MODULE_H)
                    && mouseY >= contentTop && mouseY <= contentBottom;

                int rowBg = m.isEnabled()
                    ? (hov ? 0xEE1E3252 : 0xEE162642)
                    : (hov ? VortexConstants.COLOR_PANEL_HOVER : 0xEE0F1627);
                gg.fill(colX + 1, curY, colX + colW - 1, curY + MODULE_H, rowBg);

                if (m.isEnabled()) {
                    gg.fill(colX + 1, curY, colX + 4, curY + MODULE_H, cat.getAccentColor());
                }

                // Module Name
                int textColor = m.isEnabled() ? 0xFFFFFFFF : 0xFF94A3B8;
                int rightReserve = 28;
                gg.drawString(this.font, trimToWidth(m.getName(), colW - rightReserve - 8), colX + 7, curY + 6, textColor, true);

                // Toggle dot + expand arrow
                int dotX = colX + colW - 24;
                gg.fill(dotX, curY + 6, dotX + 12, curY + 14, m.isEnabled() ? cat.getAccentColor() : 0xFF334155);
                int knobX = m.isEnabled() ? (dotX + 6) : (dotX + 1);
                gg.fill(knobX, curY + 7, knobX + 5, curY + 13, 0xFFFFFFFF);

                String arrow = m.isExpanded() ? "▾" : "▸";
                gg.drawString(this.font, arrow, colX + colW - 9, curY + 6, 0xFF94A3B8, false);

                // Subtle bottom divider
                gg.fill(colX + 2, curY + MODULE_H - 1, colX + colW - 2, curY + MODULE_H, 0x44263554);

                if (hov) {
                    String bindStr = m.getKeyCode() > 0 ? (" [" + VortexConstants.getKeyDisplayName(m.getKeyCode()) + "]") : "";
                    hoveredHint = m.getName() + bindStr + " — " + m.getDescription();
                }

                curY += MODULE_H;

                // Expanded settings drawer
                if (m.isExpanded()) {
                    for (Setting s : m.getSettings()) {
                        if (s instanceof BoolSetting bs) {
                            boolean sh = inside(mouseX, mouseY, colX + 2, curY, colW - 4, SETTING_H);
                            gg.fill(colX + 2, curY, colX + colW - 2, curY + SETTING_H, sh ? 0xEE182338 : 0xEE0B111F);
                            gg.drawString(this.font, trimToWidth(bs.getName(), colW - 26), colX + 8, curY + 5, 0xFFCBD5E1, false);
                            gg.fill(colX + colW - 16, curY + 5, colX + colW - 7, curY + 13, bs.get() ? cat.getAccentColor() : 0xFF334155);
                            if (sh) hoveredHint = bs.getName() + ": " + bs.getDescription();
                            curY += SETTING_H;
                        } else if (s instanceof DoubleSetting ds) {
                            boolean sh = inside(mouseX, mouseY, colX + 2, curY, colW - 4, SLIDER_H);
                            gg.fill(colX + 2, curY, colX + colW - 2, curY + SLIDER_H, sh ? 0xEE182338 : 0xEE0B111F);
                            String valText = ds.getFormatted();
                            gg.drawString(this.font, trimToWidth(ds.getName(), colW - this.font.width(valText) - 16), colX + 8, curY + 3, 0xFFCBD5E1, false);
                            gg.drawString(this.font, valText, colX + colW - this.font.width(valText) - 6, curY + 3, cat.getAccentColor(), false);

                            int sx = colX + 8;
                            int sy = curY + 15;
                            int sw = colW - 16;
                            gg.fill(sx, sy, sx + sw, sy + 4, 0xFF1E293B);
                            int fillW = (int) Math.round(sw * ds.getNormalized());
                            gg.fill(sx, sy, sx + fillW, sy + 4, cat.getAccentColor());
                            gg.fill(sx + Math.max(0, fillW - 2), sy - 1, sx + Math.min(sw, fillW + 2), sy + 5, 0xFFFFFFFF);

                            sliderZones.add(new SliderZone(ds, sx, curY, sw, SLIDER_H));
                            if (sh) hoveredHint = ds.getName() + " (" + valText + "): " + ds.getDescription();
                            curY += SLIDER_H;
                        } else if (s instanceof ModeSetting ms) {
                            boolean sh = inside(mouseX, mouseY, colX + 2, curY, colW - 4, SETTING_H);
                            gg.fill(colX + 2, curY, colX + colW - 2, curY + SETTING_H, sh ? 0xEE182338 : 0xEE0B111F);
                            String mv = ms.get();
                            gg.drawString(this.font, trimToWidth(ms.getName(), colW - this.font.width(mv) - 18), colX + 8, curY + 5, 0xFFCBD5E1, false);
                            gg.drawString(this.font, mv, colX + colW - this.font.width(mv) - 6, curY + 5, cat.getAccentColor(), false);
                            if (sh) hoveredHint = ms.getName() + " (клик для смены): " + ms.getDescription();
                            curY += SETTING_H;
                        }
                    }

                    // Keybind Row at bottom of module settings
                    boolean kbHov = inside(mouseX, mouseY, colX + 2, curY, colW - 4, SETTING_H);
                    gg.fill(colX + 2, curY, colX + colW - 2, curY + SETTING_H, kbHov ? 0xEE1D2A44 : 0xEE090F1C);
                    boolean listening = listeningKeyModule == m;
                    String keyText = listening ? "..." : VortexConstants.getKeyDisplayName(m.getKeyCode());
                    gg.drawString(this.font, "Бинд", colX + 8, curY + 5, 0xFF94A3B8, false);
                    gg.drawString(this.font, "[" + keyText + "]", colX + colW - this.font.width("[" + keyText + "]") - 6, curY + 5,
                        listening ? 0xFFFBBF24 : 0xFF38BDF8, false);
                    if (kbHov) hoveredHint = "Нажмите ЛКМ и затем любую клавишу, чтобы назначить быстрый бинд (Delete — убрать)";
                    curY += SETTING_H;
                }
            }
        }

        gg.disableScissor();

        // 3. Bottom Tooltip / Hint Bar
        int by = this.height - BOTTOM_BAR_H;
        gg.fill(0, by, this.width, this.height, 0xF20B1122);
        gg.fill(0, by, this.width, by + 1, 0x8838BDF8);
        gg.drawString(this.font, trimToWidth(hoveredHint, this.width - 20), 10, by + 7, 0xFFE2E8F0, true);
    }

    @Override
    public boolean mouseClicked(MouseButtonEvent event, boolean doubleClick) {
        double mx = event.x();
        double my = event.y();
        int button = event.button();
        Minecraft mc = this.minecraft != null ? this.minecraft : Minecraft.getInstance();

        // Header Close Button
        if (button == 0 && inside(mx, my, closeBtnX, closeBtnY, closeBtnW, closeBtnH)) {
            onClose();
            return true;
        }

        // Header Preset Buttons
        if (button == 0) {
            for (PresetBtn pb : presetButtons) {
                if (inside(mx, my, pb.x(), pb.y(), pb.w(), pb.h())) {
                    VortexClient.getModules().applyPreset(pb.id(), mc);
                    VortexClient.saveConfig();
                    PlayerUtil.notifyActionBar(mc, "§b⚡ VortexPvE §7» Пресет: §f" + pb.label());
                    return true;
                }
            }
        }

        int contentTop = TOP_BAR_H + 8;
        int contentBottom = this.height - BOTTOM_BAR_H - 6;
        if (my < contentTop || my > contentBottom) {
            listeningKeyModule = null;
            return false;
        }

        // Check Sliders first
        if (button == 0) {
            for (SliderZone sz : sliderZones) {
                if (inside(mx, my, sz.x() - 4, sz.y(), sz.w() + 8, sz.h())) {
                    draggingSlider = sz.setting();
                    draggingSliderX = sz.x();
                    draggingSliderW = Math.max(1, sz.w());
                    updateSliderFromMouse(mx);
                    return true;
                }
            }
        }

        // Walk columns for module & setting clicks
        Category[] cats = Category.values();
        int pad = 8;
        int gap = 7;
        int usableW = this.width - pad * 2;
        int colW = Math.max(96, (usableW - gap * (cats.length - 1)) / cats.length);

        for (int cIdx = 0; cIdx < cats.length; cIdx++) {
            Category cat = cats[cIdx];
            int colX = pad + cIdx * (colW + gap);
            int curY = contentTop - scrollOffset + 23;

            for (PvEModule m : VortexClient.getModules().getByCategory(cat)) {
                if (inside(mx, my, colX + 1, curY, colW - 2, MODULE_H)) {
                    listeningKeyModule = null;
                    if (button == 0) {
                        // Clicking the right arrow expands settings; clicking body toggles module
                        if (mx >= colX + colW - 12) {
                            m.toggleExpanded();
                        } else {
                            m.toggle(mc);
                            VortexClient.saveConfig();
                        }
                    } else if (button == 1) {
                        m.toggleExpanded();
                    }
                    return true;
                }
                curY += MODULE_H;

                if (m.isExpanded()) {
                    for (Setting s : m.getSettings()) {
                        int sh = (s instanceof DoubleSetting) ? SLIDER_H : SETTING_H;
                        if (inside(mx, my, colX + 2, curY, colW - 4, sh)) {
                            listeningKeyModule = null;
                            if (s instanceof BoolSetting bs && button == 0) {
                                bs.toggle();
                                VortexClient.saveConfig();
                                return true;
                            } else if (s instanceof ModeSetting ms && (button == 0 || button == 1)) {
                                ms.next();
                                VortexClient.saveConfig();
                                return true;
                            }
                        }
                        curY += sh;
                    }
                    // Keybind row
                    if (inside(mx, my, colX + 2, curY, colW - 4, SETTING_H)) {
                        if (button == 0) {
                            listeningKeyModule = (listeningKeyModule == m) ? null : m;
                        } else if (button == 1) {
                            m.setKeyCode(-1);
                            listeningKeyModule = null;
                            VortexClient.saveConfig();
                        }
                        return true;
                    }
                    curY += SETTING_H;
                }
            }
        }

        listeningKeyModule = null;
        return super.mouseClicked(event, doubleClick);
    }

    @Override
    public boolean mouseDragged(MouseButtonEvent event, double dragX, double dragY) {
        if (draggingSlider != null) {
            updateSliderFromMouse(event.x());
            return true;
        }
        return super.mouseDragged(event, dragX, dragY);
    }

    @Override
    public boolean mouseReleased(MouseButtonEvent event) {
        if (draggingSlider != null) {
            draggingSlider = null;
            VortexClient.saveConfig();
            return true;
        }
        return super.mouseReleased(event);
    }

    @Override
    public boolean mouseScrolled(double mouseX, double mouseY, double scrollX, double scrollY) {
        scrollOffset = Math.max(0, Math.min(360, scrollOffset - (int) Math.round(scrollY * 18)));
        return true;
    }

    @Override
    public boolean keyPressed(KeyEvent event) {
        int key = event.key();
        if (listeningKeyModule != null) {
            if (key == GLFW.GLFW_KEY_ESCAPE || key == GLFW.GLFW_KEY_DELETE || key == GLFW.GLFW_KEY_BACKSPACE) {
                listeningKeyModule.setKeyCode(-1);
            } else {
                listeningKeyModule.setKeyCode(key);
            }
            listeningKeyModule = null;
            VortexClient.saveConfig();
            return true;
        }
        if (key == GLFW.GLFW_KEY_ESCAPE) {
            onClose();
            return true;
        }
        if (VortexClient.isMenuTriggerKey(key)) {
            if (System.currentTimeMillis() - openedAtMs >= 220L) {
                onClose();
            }
            return true;
        }
        return super.keyPressed(event);
    }

    private void updateSliderFromMouse(double mouseX) {
        if (draggingSlider == null) return;
        double ratio = (mouseX - draggingSliderX) / (double) draggingSliderW;
        draggingSlider.setNormalized(ratio);
    }

    private int computeColumnHeight(List<PvEModule> mods) {
        int h = 23 + 4;
        for (PvEModule m : mods) {
            h += MODULE_H;
            if (m.isExpanded()) {
                for (Setting s : m.getSettings()) {
                    h += (s instanceof DoubleSetting) ? SLIDER_H : SETTING_H;
                }
                h += SETTING_H; // Keybind row
            }
        }
        return h;
    }

    private String trimToWidth(String text, int maxW) {
        if (text == null || this.font == null || maxW <= 8) return "";
        if (this.font.width(text) <= maxW) return text;
        String t = text;
        while (t.length() > 1 && this.font.width(t + "..") > maxW) {
            t = t.substring(0, t.length() - 1);
        }
        return t + "..";
    }

    private static boolean inside(double mx, double my, int x, int y, int w, int h) {
        return mx >= x && mx <= x + w && my >= y && my <= y + h;
    }
}
