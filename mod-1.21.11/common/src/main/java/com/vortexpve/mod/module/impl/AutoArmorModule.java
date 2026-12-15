package com.vortexpve.mod.module.impl;

import com.vortexpve.mod.module.Category;
import com.vortexpve.mod.module.PvEModule;
import com.vortexpve.mod.util.PlayerUtil;
import net.minecraft.client.Minecraft;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.entity.player.Inventory;
import net.minecraft.world.inventory.ClickType;
import net.minecraft.world.item.ItemStack;

public class AutoArmorModule extends PvEModule {
    private int cooldown = 0;

    public AutoArmorModule() {
        super("auto_armor", "AutoArmor", "Автоматически надевает лучшую броню из инвентаря", Category.SURVIVAL);
    }

    @Override
    public void onTick(Minecraft mc) {
        if (mc.player == null || mc.gameMode == null || mc.screen != null) return;
        if (cooldown > 0) {
            cooldown--;
            return;
        }

        Inventory inv = mc.player.getInventory();
        EquipmentSlot[] armorSlots = { EquipmentSlot.HEAD, EquipmentSlot.CHEST, EquipmentSlot.LEGS, EquipmentSlot.FEET };
        int containerId = mc.player.inventoryMenu != null ? mc.player.inventoryMenu.containerId : 0;

        for (EquipmentSlot eq : armorSlots) {
            ItemStack current = mc.player.getItemBySlot(eq);
            int curScore = PlayerUtil.scoreArmor(current);
            int bestInvSlot = -1;
            int bestScore = curScore;

            for (int i = 0; i < 36; i++) {
                ItemStack candidate = inv.getItem(i);
                if (candidate.isEmpty()) continue;
                if (PlayerUtil.getArmorSlot(candidate) != eq) continue;
                int score = PlayerUtil.scoreArmor(candidate);
                if (score > bestScore) {
                    bestScore = score;
                    bestInvSlot = i;
                }
            }

            if (bestInvSlot != -1) {
                int srcSlot = PlayerUtil.invSlotToContainerSlot(bestInvSlot);
                int dstSlot = PlayerUtil.armorSlotToContainerSlot(eq);
                if (dstSlot != -1) {
                    if (current.isEmpty()) {
                        mc.gameMode.handleInventoryMouseClick(containerId, srcSlot, 0, ClickType.QUICK_MOVE, mc.player);
                    } else {
                        mc.gameMode.handleInventoryMouseClick(containerId, srcSlot, 0, ClickType.PICKUP, mc.player);
                        mc.gameMode.handleInventoryMouseClick(containerId, dstSlot, 0, ClickType.PICKUP, mc.player);
                        mc.gameMode.handleInventoryMouseClick(containerId, srcSlot, 0, ClickType.PICKUP, mc.player);
                    }
                    cooldown = 8;
                    return;
                }
            }
        }
        cooldown = 20;
    }
}
