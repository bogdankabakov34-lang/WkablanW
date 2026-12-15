package com.vortexpve.mod.module.impl;

import com.vortexpve.mod.module.Category;
import com.vortexpve.mod.module.PvEModule;
import com.vortexpve.mod.settings.BoolSetting;
import com.vortexpve.mod.settings.DoubleSetting;
import com.vortexpve.mod.stats.SessionStats;
import com.vortexpve.mod.util.PlayerUtil;
import net.minecraft.client.Minecraft;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.phys.Vec3;

public class KillAuraPvEModule extends PvEModule {
    private final DoubleSetting range = addDouble("range", "Дистанция", "Радиус атаки враждебных мобов", 4.2, 2.5, 5.5, 0.1);
    private final BoolSetting cooldown19 = addBool("cooldown19", "Кулдаун 1.9+", "Ждать полного заряда удара для макс. урона", true);
    private final BoolSetting autoRotate = addBool("autoRotate", "Авто-наведение", "Плавно поворачиваться к цели", true);
    private final BoolSetting autoWeapon = addBool("autoWeapon", "Авто-меч", "Переключаться на лучший меч в хотбаре", true);
    private final BoolSetting targetAnimals = addBool("animals", "Бить животных", "Также атаковать мирных животных для фарма мяса/кожи", false);
    private final BoolSetting autoCrit = addBool("autoCrit", "Авто-крит прыжок", "Прыгать перед ударом для 1.5x крита", false);

    private int fallbackCooldown = 0;

    public KillAuraPvEModule() {
        super("killaura_pve", "KillAura PvE", "Автоматически бьёт враждебных мобов вокруг (никогда не бьёт игроков)", Category.COMBAT);
    }

    @Override
    public String getStatusTag() {
        return range.getFormatted() + "м";
    }

    @Override
    public void onTick(Minecraft mc) {
        if (mc.player == null || mc.level == null || mc.gameMode == null) return;
        if (mc.screen != null) return;
        if (mc.player.isUsingItem()) return;

        if (fallbackCooldown > 0) fallbackCooldown--;

        double maxDist = range.get();
        LivingEntity bestTarget = null;
        double bestDist = maxDist + 0.01;

        for (Entity e : mc.level.entitiesForRendering()) {
            if (e == mc.player || e instanceof Player) continue;
            boolean valid = PlayerUtil.isHostileMob(e) || (targetAnimals.get() && PlayerUtil.isPassiveAnimal(e));
            if (!valid) continue;
            double d = e.distanceTo(mc.player);
            if (d < bestDist) {
                bestDist = d;
                bestTarget = (LivingEntity) e;
            }
        }

        if (bestTarget == null) return;

        if (autoWeapon.get()) {
            int weaponSlot = PlayerUtil.findBestWeaponSlot(mc.player);
            if (weaponSlot != -1) {
                PlayerUtil.selectHotbarSlot(mc, weaponSlot);
            }
        }

        if (autoRotate.get()) {
            Vec3 aimPos = new Vec3(bestTarget.getX(), bestTarget.getY() + bestTarget.getBbHeight() * 0.65, bestTarget.getZ());
            PlayerUtil.lookAt(mc.player, aimPos, 0.55f);
        }

        if (autoCrit.get() && mc.player.onGround() && !mc.player.isInWater()) {
            mc.player.jumpFromGround();
        }

        boolean ready;
        if (cooldown19.get()) {
            ready = mc.player.getAttackStrengthScale(0.5f) >= 0.92f;
        } else {
            ready = fallbackCooldown == 0;
        }

        if (ready) {
            mc.gameMode.attack(mc.player, bestTarget);
            mc.player.swing(InteractionHand.MAIN_HAND);
            SessionStats.incMobs();
            fallbackCooldown = 5;
        }
    }
}
