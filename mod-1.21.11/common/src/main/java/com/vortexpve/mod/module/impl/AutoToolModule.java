package com.vortexpve.mod.module.impl;

import com.vortexpve.mod.module.Category;
import com.vortexpve.mod.module.PvEModule;
import com.vortexpve.mod.settings.BoolSetting;
import com.vortexpve.mod.util.PlayerUtil;
import net.minecraft.client.Minecraft;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.HitResult;

public class AutoToolModule extends PvEModule {
    private final BoolSetting switchBack = addBool("switchBack", "Возвращать слот", "Вернуть прошлый предмет после того, как блок сломан", true);
    private int savedSlot = -1;

    public AutoToolModule() {
        super("auto_tool", "AutoTool", "Мгновенно выбирает самый быстрый инструмент из хотбара под блок, который вы копаете", Category.MINING);
    }

    @Override
    public void onTick(Minecraft mc) {
        if (mc.player == null || mc.level == null || mc.gameMode == null || mc.options == null) return;
        boolean mining = mc.gameMode.isDestroying() || mc.options.keyAttack.isDown();
        if (mining && mc.hitResult != null && mc.hitResult.getType() == HitResult.Type.BLOCK && mc.screen == null) {
            BlockHitResult bhr = (BlockHitResult) mc.hitResult;
            BlockState state = mc.level.getBlockState(bhr.getBlockPos());
            if (state != null && !state.isAir()) {
                int best = PlayerUtil.findBestToolSlot(mc.player, state);
                if (best != -1 && best != mc.player.getInventory().getSelectedSlot()) {
                    if (savedSlot == -1) {
                        savedSlot = mc.player.getInventory().getSelectedSlot();
                    }
                    PlayerUtil.selectHotbarSlot(mc, best);
                }
            }
        } else if (savedSlot != -1) {
            if (switchBack.get()) {
                PlayerUtil.selectHotbarSlot(mc, savedSlot);
            }
            savedSlot = -1;
        }
    }
}
