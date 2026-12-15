package com.vortexpve.mod.util;

import net.minecraft.client.Minecraft;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.core.component.DataComponents;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.network.chat.Component;
import net.minecraft.network.protocol.game.ServerboundSetCarriedItemPacket;
import net.minecraft.resources.Identifier;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.MobCategory;
import net.minecraft.world.entity.animal.Animal;
import net.minecraft.world.entity.monster.Monster;
import net.minecraft.world.entity.player.Inventory;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.food.FoodProperties;
import net.minecraft.world.inventory.ClickType;
import net.minecraft.world.item.BlockItem;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.equipment.Equippable;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.Vec3;

import java.lang.reflect.Method;
import java.util.function.Predicate;

public final class PlayerUtil {
    private static Method setSharedFlagMethod;
    private static boolean sharedFlagChecked = false;

    private PlayerUtil() {}

    public static void selectHotbarSlot(Minecraft mc, int slot) {
        if (mc == null || mc.player == null || slot < 0 || slot > 8) return;
        Inventory inv = mc.player.getInventory();
        if (inv.getSelectedSlot() != slot) {
            inv.setSelectedSlot(slot);
            if (mc.getConnection() != null) {
                mc.getConnection().send(new ServerboundSetCarriedItemPacket(slot));
            }
        }
    }

    public static void lookAt(LocalPlayer player, Vec3 target, float smoothness) {
        if (player == null || target == null) return;
        Vec3 eye = player.getEyePosition();
        double dx = target.x - eye.x;
        double dy = target.y - eye.y;
        double dz = target.z - eye.z;
        double horiz = Math.sqrt(dx * dx + dz * dz);
        float targetYaw = (float) (Math.toDegrees(Math.atan2(dz, dx)) - 90.0);
        float targetPitch = (float) (-Math.toDegrees(Math.atan2(dy, Math.max(0.001, horiz))));
        targetPitch = Math.max(-90.0f, Math.min(90.0f, targetPitch));

        if (smoothness <= 0.05f || smoothness >= 1.0f) {
            player.setYRot(targetYaw);
            player.setXRot(targetPitch);
            return;
        }
        float curYaw = player.getYRot();
        float curPitch = player.getXRot();
        float diffYaw = wrapDegrees(targetYaw - curYaw);
        float diffPitch = targetPitch - curPitch;
        player.setYRot(curYaw + diffYaw * smoothness);
        player.setXRot(Math.max(-90.0f, Math.min(90.0f, curPitch + diffPitch * smoothness)));
    }

    private static float wrapDegrees(float angle) {
        float a = angle % 360.0f;
        if (a >= 180.0f) a -= 360.0f;
        if (a < -180.0f) a += 360.0f;
        return a;
    }

    public static String getItemPath(ItemStack stack) {
        if (stack == null || stack.isEmpty()) return "";
        Item item = stack.getItem();
        if (item == null) return "";
        Identifier id = BuiltInRegistries.ITEM.getKey(item);
        return id != null ? id.getPath() : "";
    }

    public static String getBlockPath(BlockState state) {
        if (state == null || state.isAir()) return "air";
        Block block = state.getBlock();
        if (block == null) return "air";
        Identifier id = BuiltInRegistries.BLOCK.getKey(block);
        return id != null ? id.getPath() : "";
    }

    public static boolean isHostileMob(Entity entity) {
        if (entity == null || entity instanceof Player) return false;
        if (!(entity instanceof LivingEntity living)) return false;
        if (!living.isAlive() || living.isDeadOrDying() || living.getHealth() <= 0.0f) return false;
        if (entity instanceof Monster) return true;
        return entity.getType() != null && entity.getType().getCategory() == MobCategory.MONSTER;
    }

    public static boolean isPassiveAnimal(Entity entity) {
        if (entity == null || entity instanceof Player) return false;
        if (!(entity instanceof Animal animal)) return false;
        return animal.isAlive() && !animal.isDeadOrDying() && animal.getHealth() > 0.0f;
    }

    public static boolean isValidPlayerTarget(Entity entity, Player self, boolean ignoreCreative) {
        if (entity == null || entity == self) return false;
        if (!(entity instanceof Player other)) return false;
        if (!other.isAlive() || other.isDeadOrDying() || other.getHealth() <= 0.0f) return false;
        if (other.isSpectator()) return false;
        if (ignoreCreative && other.hasInfiniteMaterials()) return false;
        return true;
    }

    public static int scoreWeapon(ItemStack stack) {
        if (stack == null || stack.isEmpty()) return 0;
        String path = getItemPath(stack);
        if (path.endsWith("_sword")) {
            if (path.startsWith("netherite_")) return 120;
            if (path.startsWith("diamond_")) return 110;
            if (path.startsWith("iron_")) return 95;
            if (path.startsWith("stone_")) return 80;
            if (path.startsWith("golden_")) return 70;
            if (path.startsWith("wooden_")) return 60;
            return 85;
        }
        if (path.endsWith("_axe")) {
            if (path.startsWith("netherite_")) return 105;
            if (path.startsWith("diamond_")) return 98;
            if (path.startsWith("iron_")) return 85;
            if (path.startsWith("stone_")) return 75;
            if (path.startsWith("golden_")) return 55;
            if (path.startsWith("wooden_")) return 50;
            return 72;
        }
        if (path.equals("mace") || path.equals("trident")) return 108;
        return 0;
    }

    public static int findBestWeaponSlot(Player player) {
        if (player == null) return -1;
        Inventory inv = player.getInventory();
        int bestSlot = -1;
        int bestScore = 0;
        for (int i = 0; i < 9; i++) {
            int score = scoreWeapon(inv.getItem(i));
            if (score > bestScore) {
                bestScore = score;
                bestSlot = i;
            }
        }
        return bestSlot;
    }

    public static int findBestToolSlot(Player player, BlockState state) {
        if (player == null || state == null || state.isAir()) return -1;
        Inventory inv = player.getInventory();
        int bestSlot = -1;
        float bestSpeed = 1.0f;
        for (int i = 0; i < 9; i++) {
            ItemStack stack = inv.getItem(i);
            if (stack.isEmpty()) continue;
            float speed = stack.getDestroySpeed(state);
            if (speed > bestSpeed) {
                bestSpeed = speed;
                bestSlot = i;
            }
        }
        return bestSlot;
    }

    public static boolean isBadFood(String path) {
        return path.equals("rotten_flesh")
            || path.equals("spider_eye")
            || path.equals("poisonous_potato")
            || path.equals("pufferfish")
            || path.equals("chorus_fruit")
            || path.equals("suspicious_stew");
    }

    public static int findBestFoodSlot(Player player) {
        if (player == null) return -1;
        Inventory inv = player.getInventory();
        int bestSlot = -1;
        float bestScore = -1.0f;
        for (int i = 0; i < 9; i++) {
            ItemStack stack = inv.getItem(i);
            if (stack.isEmpty() || !stack.has(DataComponents.FOOD)) continue;
            String path = getItemPath(stack);
            if (isBadFood(path)) continue;
            FoodProperties food = stack.get(DataComponents.FOOD);
            if (food == null) continue;
            float score = food.nutrition() + food.saturation() * 2.0f;
            if (path.equals("golden_carrot")) score += 6.0f;
            if (path.equals("cooked_beef") || path.equals("cooked_porkchop")) score += 4.0f;
            if (path.equals("golden_apple") || path.equals("enchanted_golden_apple")) score -= 2.0f;
            if (score > bestScore) {
                bestScore = score;
                bestSlot = i;
            }
        }
        return bestSlot;
    }

    public static int findItemInHotbar(Player player, Predicate<ItemStack> predicate) {
        if (player == null) return -1;
        Inventory inv = player.getInventory();
        for (int i = 0; i < 9; i++) {
            ItemStack s = inv.getItem(i);
            if (!s.isEmpty() && predicate.test(s)) return i;
        }
        return -1;
    }

    public static int findItemInInventory(Player player, Predicate<ItemStack> predicate) {
        if (player == null) return -1;
        Inventory inv = player.getInventory();
        for (int i = 0; i < 36; i++) {
            ItemStack s = inv.getItem(i);
            if (!s.isEmpty() && predicate.test(s)) return i;
        }
        return -1;
    }

    public static int invSlotToContainerSlot(int invSlot) {
        if (invSlot >= 0 && invSlot <= 8) return 36 + invSlot;
        return invSlot;
    }

    public static void swapInventorySlotToOffhand(Minecraft mc, int invSlot) {
        if (mc == null || mc.player == null || mc.gameMode == null) return;
        int containerSlot = invSlotToContainerSlot(invSlot);
        int containerId = mc.player.inventoryMenu != null ? mc.player.inventoryMenu.containerId : 0;
        mc.gameMode.handleInventoryMouseClick(containerId, containerSlot, 40, ClickType.SWAP, mc.player);
    }

    public static EquipmentSlot getArmorSlot(ItemStack stack) {
        if (stack == null || stack.isEmpty()) return null;
        if (stack.has(DataComponents.EQUIPPABLE)) {
            Equippable eq = stack.get(DataComponents.EQUIPPABLE);
            if (eq != null) {
                EquipmentSlot s = eq.slot();
                if (s == EquipmentSlot.HEAD || s == EquipmentSlot.CHEST || s == EquipmentSlot.LEGS || s == EquipmentSlot.FEET) {
                    return s;
                }
            }
        }
        String p = getItemPath(stack);
        if (p.endsWith("_helmet") || p.equals("turtle_helmet")) return EquipmentSlot.HEAD;
        if (p.endsWith("_chestplate")) return EquipmentSlot.CHEST;
        if (p.endsWith("_leggings")) return EquipmentSlot.LEGS;
        if (p.endsWith("_boots")) return EquipmentSlot.FEET;
        return null;
    }

    public static int scoreArmor(ItemStack stack) {
        if (stack == null || stack.isEmpty()) return 0;
        String p = getItemPath(stack);
        if (p.equals("elytra")) return 0;
        if (p.startsWith("netherite_")) return 60;
        if (p.startsWith("diamond_")) return 50;
        if (p.startsWith("iron_")) return 35;
        if (p.startsWith("turtle_")) return 32;
        if (p.startsWith("chainmail_")) return 28;
        if (p.startsWith("golden_")) return 22;
        if (p.startsWith("leather_")) return 15;
        return 10;
    }

    public static int armorSlotToContainerSlot(EquipmentSlot slot) {
        return switch (slot) {
            case HEAD -> 5;
            case CHEST -> 6;
            case LEGS -> 7;
            case FEET -> 8;
            default -> -1;
        };
    }

    public static boolean isOreBlock(String path) {
        return path.endsWith("_ore") || path.equals("ancient_debris") || path.equals("gilded_blackstone");
    }

    public static boolean isLogBlock(String path) {
        return path.endsWith("_log") || path.endsWith("_stem") || path.endsWith("_wood");
    }

    public static boolean isSolidBuildingBlock(ItemStack stack) {
        if (stack == null || stack.isEmpty()) return false;
        if (!(stack.getItem() instanceof BlockItem)) return false;
        String p = getItemPath(stack);
        if (p.isEmpty()) return false;
        if (p.contains("torch") || p.contains("sapling") || p.contains("flower")
            || p.contains("tulip") || p.contains("carpet") || p.contains("rail")
            || p.contains("sign") || p.contains("button") || p.contains("pressure_plate")
            || p.contains("bed") || p.contains("chest") || p.contains("barrel")
            || p.contains("shulker") || p.contains("furnace") || p.contains("anvil")
            || p.contains("ladder") || p.contains("vine") || p.contains("door")
            || p.contains("trapdoor") || p.contains("banner") || p.contains("skull")
            || p.contains("head") || p.contains("tnt") || p.contains("cactus")
            || p.contains("web") || p.contains("scaffolding") || p.contains("snow")
            || p.contains("redstone") || p.contains("lever") || p.contains("repeater")
            || p.contains("comparator") || p.contains("seed") || p.contains("mushroom")
            || p.contains("fern") || p.contains("grass") || p.contains("coral")) {
            return false;
        }
        return true;
    }

    public static int findBuildingBlockSlot(Player player) {
        if (player == null) return -1;
        Inventory inv = player.getInventory();
        for (int i = 0; i < 9; i++) {
            if (isSolidBuildingBlock(inv.getItem(i))) {
                return i;
            }
        }
        return -1;
    }

    public static void setClientGlowing(Entity entity, boolean glowing) {
        if (entity == null) return;
        try {
            if (!sharedFlagChecked) {
                sharedFlagChecked = true;
                try {
                    setSharedFlagMethod = Entity.class.getDeclaredMethod("setSharedFlag", int.class, boolean.class);
                    setSharedFlagMethod.setAccessible(true);
                } catch (Throwable ignored) {
                    setSharedFlagMethod = null;
                }
            }
            if (setSharedFlagMethod != null) {
                setSharedFlagMethod.invoke(entity, 6, glowing);
            } else {
                entity.setGlowingTag(glowing);
            }
        } catch (Throwable ignored) {}
    }

    public static void notifyActionBar(Minecraft mc, String message) {
        if (mc != null && mc.player != null) {
            mc.player.displayClientMessage(Component.literal(message), true);
        }
    }
}
