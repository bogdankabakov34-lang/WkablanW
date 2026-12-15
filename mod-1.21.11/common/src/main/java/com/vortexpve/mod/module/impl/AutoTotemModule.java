package com.vortexpve.mod.module.impl;

import com.vortexpve.mod.module.Category;
import com.vortexpve.mod.module.PvEModule;
import com.vortexpve.mod.settings.DoubleSetting;
import com.vortexpve.mod.stats.SessionStats;
import com.vortexpve.mod.util.PlayerUtil;
import net.minecraft.client.Minecraft;
import net.minecraft.world.item.Items;

public class AutoTotemModule extends PvEModule {
    private final DoubleSetting hpThreshold = addDouble("hpThreshold", "Порог HP", "20 = держать тотем всегда; ниже = ставить при падении HP", 20, 4, 20, 1);
    private int cooldown = 0;

    public AutoTotemModule() {
        super("auto_totem", "AutoTotem", "Автоматически берёт Тотем бессмертия в левую руку из инвентаря", Category.SURVIVAL);
    }

    @Override
    public String getStatusTag() {
        return hpThreshold.getInt() >= 20 ? "ВСЕГДА" : "<=" + hpThreshold.getInt() + "HP";
    }

    @Override
    public void onTick(Minecraft mc) {
        if (mc.player == null || mc.gameMode == null) return;
        if (mc.screen != null) return;
        if (cooldown > 0) {
            cooldown--;
            return;
        }
        if (mc.player.getOffhandItem().is(Items.TOTEM_OF_UNDYING)) return;
        if (mc.player.getHealth() > hpThreshold.getInt() && hpThreshold.getInt() < 20) return;

        int slot = PlayerUtil.findItemInInventory(mc.player, s -> s.is(Items.TOTEM_OF_UNDYING));
        if (slot != -1) {
            PlayerUtil.swapInventorySlotToOffhand(mc, slot);
            SessionStats.incTotem();
            cooldown = 6;
        }
    }
}
