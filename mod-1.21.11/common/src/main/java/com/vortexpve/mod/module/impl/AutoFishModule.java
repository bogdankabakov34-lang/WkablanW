package com.vortexpve.mod.module.impl;

import com.vortexpve.mod.module.Category;
import com.vortexpve.mod.module.PvEModule;
import com.vortexpve.mod.settings.DoubleSetting;
import com.vortexpve.mod.stats.SessionStats;
import com.vortexpve.mod.util.PlayerUtil;
import net.minecraft.client.Minecraft;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.entity.projectile.FishingHook;
import net.minecraft.world.item.Items;
import net.minecraft.world.phys.Vec3;

public class AutoFishModule extends PvEModule {
    private final DoubleSetting recastDelay = addDouble("recastDelay", "Задержка заброса", "Тики перед повторным забросом удочки (20 = 1с)", 15, 5, 40, 1);

    private int castTimer = 0;
    private int bobberAge = 0;
    private boolean waitingRecast = false;

    public AutoFishModule() {
        super("auto_fish", "AutoFish", "Автоматически забрасывает удочку, ловит поклёвку по поплавку и вытягивает добычу", Category.FARMING);
    }

    @Override
    public String getStatusTag() {
        return SessionStats.getFishCaught() > 0 ? "Улов:" + SessionStats.getFishCaught() : "";
    }

    @Override
    protected void onDisable(Minecraft mc) {
        castTimer = 0;
        bobberAge = 0;
        waitingRecast = false;
    }

    @Override
    public void onTick(Minecraft mc) {
        if (mc.player == null || mc.gameMode == null || mc.screen != null) return;

        int rodSlot = PlayerUtil.findItemInHotbar(mc.player, s -> s.is(Items.FISHING_ROD));
        if (rodSlot == -1) return;

        if (!mc.player.getMainHandItem().is(Items.FISHING_ROD)) {
            PlayerUtil.selectHotbarSlot(mc, rodSlot);
            return;
        }

        FishingHook hook = mc.player.fishing;
        if (hook == null) {
            bobberAge = 0;
            if (!waitingRecast) {
                waitingRecast = true;
                castTimer = recastDelay.getInt();
                return;
            }
            if (castTimer > 0) {
                castTimer--;
                return;
            }
            mc.gameMode.useItem(mc.player, InteractionHand.MAIN_HAND);
            mc.player.swing(InteractionHand.MAIN_HAND);
            waitingRecast = false;
            bobberAge = 0;
            return;
        }

        bobberAge++;
        // Let the bobber settle in water for ~1.5s before checking bite dip
        if (bobberAge < 30) return;

        Vec3 vel = hook.getDeltaMovement();
        if (Math.abs(vel.x) < 0.02 && Math.abs(vel.z) < 0.02 && vel.y < -0.045) {
            mc.gameMode.useItem(mc.player, InteractionHand.MAIN_HAND);
            mc.player.swing(InteractionHand.MAIN_HAND);
            SessionStats.incFish();
            waitingRecast = true;
            castTimer = recastDelay.getInt();
            bobberAge = 0;
        }
    }
}
