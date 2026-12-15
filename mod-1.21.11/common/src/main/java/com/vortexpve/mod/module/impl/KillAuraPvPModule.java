package com.vortexpve.mod.module.impl;

import com.vortexpve.mod.module.Category;
import com.vortexpve.mod.module.PvEModule;
import com.vortexpve.mod.settings.BoolSetting;
import com.vortexpve.mod.settings.DoubleSetting;
import com.vortexpve.mod.settings.ModeSetting;
import com.vortexpve.mod.stats.SessionStats;
import com.vortexpve.mod.util.PlayerUtil;
import net.minecraft.client.Minecraft;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.phys.Vec3;

public class KillAuraPvPModule extends PvEModule {
    private final DoubleSetting range = addDouble("range", "Дистанция", "Радиус атаки игроков", 3.8, 2.5, 5.5, 0.1);
    private final ModeSetting priority = addMode("priority", "Приоритет", "Кого атаковать в первую очередь", 0, "Ближайший", "Мин. HP");
    private final BoolSetting cooldown19 = addBool("cooldown19", "Кулдаун 1.9+", "Ждать полного заряда удара для макс. урона", true);
    private final BoolSetting autoRotate = addBool("autoRotate", "Авто-наведение", "Плавно поворачиваться к игроку", true);
    private final BoolSetting autoWeapon = addBool("autoWeapon", "Авто-меч", "Переключаться на лучший меч/топор в хотбаре", true);
    private final BoolSetting autoCrit = addBool("autoCrit", "Авто-крит прыжок", "Подпрыгивать и бить в падении для 1.5x крита", false);
    private final BoolSetting ignoreCreative = addBool("ignoreCreative", "Игнор креатива", "Не атаковать игроков в креативе и режиме наблюдателя", true);

    private int fallbackCooldown = 0;
    private String lastTargetName = "";

    public KillAuraPvPModule() {
        super("killaura_pvp", "KillAura PvP", "Автоматически атакует других игроков вокруг (приоритет, наведение, авто-меч, авто-крит)", Category.COMBAT);
    }

    @Override
    public String getStatusTag() {
        if (lastTargetName != null && !lastTargetName.isEmpty()) {
            return range.getFormatted() + "м · " + lastTargetName;
        }
        return range.getFormatted() + "м";
    }

    @Override
    protected void onDisable(Minecraft mc) {
        lastTargetName = "";
        fallbackCooldown = 0;
    }

    @Override
    public void onTick(Minecraft mc) {
        if (mc.player == null || mc.level == null || mc.gameMode == null) return;
        if (mc.screen != null) return;
        if (mc.player.isUsingItem()) return;

        if (fallbackCooldown > 0) fallbackCooldown--;

        double maxDist = range.get();
        boolean lowHpFirst = priority.getIndex() == 1;
        boolean skipCreative = ignoreCreative.get();

        Player bestTarget = null;
        double bestMetric = Double.MAX_VALUE;

        for (Entity e : mc.level.entitiesForRendering()) {
            if (!PlayerUtil.isValidPlayerTarget(e, mc.player, skipCreative)) continue;
            Player p = (Player) e;
            double d = p.distanceTo(mc.player);
            if (d > maxDist) continue;
            double metric = lowHpFirst ? p.getHealth() : d;
            if (metric < bestMetric) {
                bestMetric = metric;
                bestTarget = p;
            }
        }

        if (bestTarget == null) {
            lastTargetName = "";
            return;
        }

        lastTargetName = bestTarget.getName() != null ? bestTarget.getName().getString() : "";

        if (autoWeapon.get()) {
            int weaponSlot = PlayerUtil.findBestWeaponSlot(mc.player);
            if (weaponSlot != -1) {
                PlayerUtil.selectHotbarSlot(mc, weaponSlot);
            }
        }

        if (autoRotate.get()) {
            Vec3 aimPos = new Vec3(bestTarget.getX(), bestTarget.getY() + bestTarget.getBbHeight() * 0.68, bestTarget.getZ());
            PlayerUtil.lookAt(mc.player, aimPos, 0.65f);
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

        if (autoCrit.get() && !mc.player.onGround() && !mc.player.isInWater() && mc.player.getDeltaMovement().y > -0.05) {
            // Wait until downward fall phase for guaranteed 1.5x critical hit
            ready = false;
        }

        if (ready) {
            mc.gameMode.attack(mc.player, bestTarget);
            mc.player.swing(InteractionHand.MAIN_HAND);
            SessionStats.incMobs();
            fallbackCooldown = 5;
        }
    }
}
