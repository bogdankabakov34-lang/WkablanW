package com.vortexpve.mod.module.impl;

import com.vortexpve.mod.module.Category;
import com.vortexpve.mod.module.PvEModule;
import com.vortexpve.mod.settings.BoolSetting;
import com.vortexpve.mod.settings.DoubleSetting;
import com.vortexpve.mod.settings.ModeSetting;
import net.minecraft.client.Minecraft;
import net.minecraft.world.entity.player.Abilities;
import net.minecraft.world.phys.Vec3;

/**
 * Flight (Полёт) — поддерживает режим Креатива (Abilities) и Джетпак (Motion) с настройкой скорости и анти-киком.
 */
public class FlightModule extends PvEModule {
    private final ModeSetting mode = addMode("mode", "Режим полёта", "Креатив (плавный ванильный полёт) или Джетпак (управление вектором скорости)", 0, "Креатив", "Джетпак");
    private final DoubleSetting speed = addDouble("speed", "Скорость", "Горизонтальная скорость полёта", 1.5, 0.4, 4.5, 0.1);
    private final DoubleSetting verticalSpeed = addDouble("verticalSpeed", "Вертикаль", "Скорость подъёма (Пробел) и спуска (Shift) в режиме Джетпак", 1.0, 0.3, 3.0, 0.1);
    private final BoolSetting antiKick = addBool("antiKick", "Анти-кик полёта", "Микро-спуск раз в ~2 сек при зависании, чтобы сервер не кикал за полёт", true);

    private int hoverTicks = 0;

    public FlightModule() {
        super("flight", "Flight (Полёт)", "Полёт в выживании: плавный Креатив-режим или Джетпак с контролем скорости и анти-киком", Category.SURVIVAL);
    }

    @Override
    public String getStatusTag() {
        return mode.get() + " " + speed.getFormatted() + "x";
    }

    @Override
    protected void onEnable(Minecraft mc) {
        hoverTicks = 0;
        if (mc == null || mc.player == null) return;
        if (mode.getIndex() == 0) {
            Abilities ab = mc.player.getAbilities();
            if (ab != null) {
                ab.mayfly = true;
                ab.flying = true;
                ab.setFlyingSpeed((float) (0.05 * speed.get()));
            }
        }
    }

    @Override
    protected void onDisable(Minecraft mc) {
        hoverTicks = 0;
        if (mc == null || mc.player == null) return;
        Abilities ab = mc.player.getAbilities();
        if (ab != null) {
            boolean creative = mc.player.hasInfiniteMaterials();
            ab.mayfly = creative;
            if (!creative) {
                ab.flying = false;
            }
            ab.setFlyingSpeed(0.05f);
        }
    }

    @Override
    public void onTick(Minecraft mc) {
        if (mc.player == null || mc.level == null) return;

        Abilities ab = mc.player.getAbilities();
        mc.player.resetFallDistance();

        if (mode.getIndex() == 0) {
            // Mode 0: Vanilla Creative Flight via Abilities
            if (ab != null) {
                ab.mayfly = true;
                ab.setFlyingSpeed((float) (0.05 * speed.get()));
                if (!mc.player.onGround() && !ab.flying && mc.options != null && mc.options.keyJump != null && mc.options.keyJump.isDown()) {
                    ab.flying = true;
                }
            }
            if (antiKick.get() && !mc.player.hasInfiniteMaterials() && !mc.player.onGround() && ab != null && ab.flying) {
                hoverTicks++;
                if (hoverTicks >= 38) {
                    hoverTicks = 0;
                    Vec3 cur = mc.player.getDeltaMovement();
                    if (cur != null && cur.y >= -0.02) {
                        mc.player.setDeltaMovement(new Vec3(cur.x, -0.04, cur.z));
                    }
                }
            } else {
                hoverTicks = 0;
            }
            return;
        }

        // Mode 1: Motion / Jetpack Flight
        if (ab != null && !mc.player.hasInfiniteMaterials()) {
            ab.flying = false;
            ab.mayfly = false;
        }

        double forward = 0.0;
        double strafe = 0.0;
        double vertical = 0.0;

        if (mc.screen == null && mc.options != null) {
            if (mc.options.keyUp != null && mc.options.keyUp.isDown()) forward += 1.0;
            if (mc.options.keyDown != null && mc.options.keyDown.isDown()) forward -= 1.0;
            if (mc.options.keyLeft != null && mc.options.keyLeft.isDown()) strafe += 1.0;
            if (mc.options.keyRight != null && mc.options.keyRight.isDown()) strafe -= 1.0;
            if (mc.options.keyJump != null && mc.options.keyJump.isDown()) vertical += 1.0;
            if (mc.options.keyShift != null && mc.options.keyShift.isDown()) vertical -= 1.0;
        }

        double len = Math.sqrt(forward * forward + strafe * strafe);
        if (len > 0.001) {
            forward /= len;
            strafe /= len;
        }

        double yawRad = Math.toRadians(mc.player.getYRot());
        double sinY = Math.sin(yawRad);
        double cosY = Math.cos(yawRad);

        double hSpeed = 0.42 * speed.get();
        double vSpeed = 0.36 * verticalSpeed.get();

        // Forward = (-sinY, cosY), Left/Strafe+ = (cosY, sinY)
        double vx = (-sinY * forward + cosY * strafe) * hSpeed;
        double vz = (cosY * forward + sinY * strafe) * hSpeed;
        double vy = vertical * vSpeed;

        if (antiKick.get() && Math.abs(vy) < 0.01 && !mc.player.onGround()) {
            hoverTicks++;
            if (hoverTicks >= 36) {
                hoverTicks = 0;
                vy = -0.04;
            }
        } else {
            hoverTicks = 0;
        }

        mc.player.setDeltaMovement(new Vec3(vx, vy, vz));
    }
}
