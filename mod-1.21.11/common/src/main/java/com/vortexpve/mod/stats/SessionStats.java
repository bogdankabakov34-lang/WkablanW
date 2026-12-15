package com.vortexpve.mod.stats;

public final class SessionStats {
    private static final long START_TIME = System.currentTimeMillis();
    private static int mobsAttacked = 0;
    private static int blocksMined = 0;
    private static int cropsHarvested = 0;
    private static int cropsPlanted = 0;
    private static int fishCaught = 0;
    private static int foodsEaten = 0;
    private static int totemsEquipped = 0;
    private static int torchesPlaced = 0;

    private SessionStats() {}

    public static void incMobs() { mobsAttacked++; }
    public static void incMined() { blocksMined++; }
    public static void incHarvested() { cropsHarvested++; }
    public static void incPlanted() { cropsPlanted++; }
    public static void incFish() { fishCaught++; }
    public static void incEaten() { foodsEaten++; }
    public static void incTotem() { totemsEquipped++; }
    public static void incTorch() { torchesPlaced++; }

    public static int getMobsAttacked() { return mobsAttacked; }
    public static int getBlocksMined() { return blocksMined; }
    public static int getCropsHarvested() { return cropsHarvested; }
    public static int getCropsPlanted() { return cropsPlanted; }
    public static int getFishCaught() { return fishCaught; }
    public static int getFoodsEaten() { return foodsEaten; }
    public static int getTotemsEquipped() { return totemsEquipped; }
    public static int getTorchesPlaced() { return torchesPlaced; }

    public static long getUptimeSeconds() {
        return Math.max(1L, (System.currentTimeMillis() - START_TIME) / 1000L);
    }

    public static String getFormattedUptime() {
        long s = getUptimeSeconds();
        long h = s / 3600;
        long m = (s % 3600) / 60;
        long sec = s % 60;
        if (h > 0) {
            return String.format("%d:%02d:%02d", h, m, sec);
        }
        return String.format("%02d:%02d", m, sec);
    }
}
