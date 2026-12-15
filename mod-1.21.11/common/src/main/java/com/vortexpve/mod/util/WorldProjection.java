package com.vortexpve.mod.util;

import net.minecraft.client.Camera;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.world.phys.Vec3;

/**
 * Pure-math 3D-to-2D world-to-screen projection & fast GuiGraphics wireframe renderer.
 * Captures live interpolated Camera + exact dynamic FOV from ViewportEvent on Forge & NeoForge 1.21.11,
 * with automatic fallback to GameRenderer.getMainCamera() + Options.fov().
 */
public final class WorldProjection {
    private static volatile Vec3 cachedCamPos = null;
    private static volatile float cachedYaw = 0.0f;
    private static volatile float cachedPitch = 0.0f;
    private static volatile float cachedRoll = 0.0f;
    private static volatile float cachedFov = 70.0f;
    private static volatile long lastCameraUpdateMs = 0L;
    private static volatile long lastFovUpdateMs = 0L;

    // Frame-local orthonormal camera basis
    private static double camX, camY, camZ;
    private static double fwdX, fwdY, fwdZ;
    private static double rightX, rightY, rightZ;
    private static double upX, upY, upZ;
    private static double halfW, halfH, focalLen;
    private static int scrW, scrH;
    private static boolean frameValid = false;

    private static final double NEAR_CLIP = 0.08;

    private static final int[][] BOX_EDGES = {
        {0, 1}, {1, 2}, {2, 3}, {3, 0}, // bottom face
        {4, 5}, {5, 6}, {6, 7}, {7, 4}, // top face
        {0, 4}, {1, 5}, {2, 6}, {3, 7}  // vertical pillars
    };

    private WorldProjection() {}

    public static void onCameraAngles(Camera camera, float yaw, float pitch, float roll) {
        if (camera != null) {
            Vec3 pos = camera.position();
            if (pos != null) {
                cachedCamPos = pos;
            }
        }
        cachedYaw = yaw;
        cachedPitch = pitch;
        cachedRoll = roll;
        lastCameraUpdateMs = System.currentTimeMillis();
    }

    public static void onComputeFov(float fov, boolean usedConfiguredFov) {
        if (usedConfiguredFov && fov > 5.0f && fov < 175.0f) {
            cachedFov = fov;
            lastFovUpdateMs = System.currentTimeMillis();
        }
    }

    public static boolean beginFrame(Minecraft mc, int screenW, int screenH) {
        frameValid = false;
        if (mc == null || mc.player == null || screenW <= 0 || screenH <= 0) return false;

        long now = System.currentTimeMillis();
        Vec3 pos = cachedCamPos;
        float yaw = cachedYaw;
        float pitch = cachedPitch;
        float roll = cachedRoll;

        if (pos == null || (now - lastCameraUpdateMs) > 250L) {
            try {
                if (mc.gameRenderer != null) {
                    Camera cam = mc.gameRenderer.getMainCamera();
                    if (cam != null && cam.position() != null) {
                        pos = cam.position();
                        yaw = cam.yRot();
                        pitch = cam.xRot();
                        roll = 0.0f;
                    }
                }
            } catch (Throwable ignored) {}
        }

        if (pos == null) {
            pos = mc.player.getEyePosition();
            yaw = mc.player.getYRot();
            pitch = mc.player.getXRot();
            roll = 0.0f;
        }
        if (pos == null) return false;

        float fov = cachedFov;
        if ((now - lastFovUpdateMs) > 500L) {
            try {
                if (mc.options != null && mc.options.fov() != null) {
                    Integer optFov = mc.options.fov().get();
                    if (optFov != null && optFov >= 30 && optFov <= 130) {
                        fov = optFov.floatValue();
                    }
                }
            } catch (Throwable ignored) {}
        }
        fov = Math.max(25.0f, Math.min(160.0f, fov));

        camX = pos.x;
        camY = pos.y;
        camZ = pos.z;

        double yr = Math.toRadians(yaw);
        double pr = Math.toRadians(pitch);
        double sinY = Math.sin(yr);
        double cosY = Math.cos(yr);
        double sinP = Math.sin(pr);
        double cosP = Math.cos(pr);

        // Minecraft orthonormal camera basis:
        // Forward (yaw=0 -> +Z South, yaw=90 -> -X West, pitch=+90 -> -Y Down)
        fwdX = -sinY * cosP;
        fwdY = -sinP;
        fwdZ = cosY * cosP;

        // Right = Forward x WorldUp(0,1,0)
        double rx = -cosY;
        double ry = 0.0;
        double rz = -sinY;

        // Up = Right x Forward
        double ux = -sinY * sinP;
        double uy = cosP;
        double uz = cosY * sinP;

        if (Math.abs(roll) > 0.01f) {
            double rr = Math.toRadians(roll);
            double cr = Math.cos(rr);
            double sr = Math.sin(rr);
            rightX = rx * cr + ux * sr;
            rightY = ry * cr + uy * sr;
            rightZ = rz * cr + uz * sr;
            upX = ux * cr - rx * sr;
            upY = uy * cr - ry * sr;
            upZ = uz * cr - rz * sr;
        } else {
            rightX = rx;
            rightY = ry;
            rightZ = rz;
            upX = ux;
            upY = uy;
            upZ = uz;
        }

        scrW = screenW;
        scrH = screenH;
        halfW = screenW * 0.5;
        halfH = screenH * 0.5;
        focalLen = halfH / Math.tan(Math.toRadians(fov * 0.5));
        frameValid = true;
        return true;
    }

    public static boolean isFrameValid() {
        return frameValid;
    }

    public static int getScreenWidth() {
        return scrW;
    }

    public static int getScreenHeight() {
        return scrH;
    }

    public static double[] toCameraSpace(double wx, double wy, double wz) {
        double dx = wx - camX;
        double dy = wy - camY;
        double dz = wz - camZ;
        double cx = dx * rightX + dy * rightY + dz * rightZ;
        double cy = dx * upX + dy * upY + dz * upZ;
        double cz = dx * fwdX + dy * fwdY + dz * fwdZ;
        return new double[]{cx, cy, cz};
    }

    /**
     * Projects a world point to GUI coordinates {screenX, screenY, depth}, or null if behind camera.
     */
    public static double[] project(double wx, double wy, double wz) {
        if (!frameValid) return null;
        double dx = wx - camX;
        double dy = wy - camY;
        double dz = wz - camZ;
        double cz = dx * fwdX + dy * fwdY + dz * fwdZ;
        if (cz <= NEAR_CLIP) return null;
        double cx = dx * rightX + dy * rightY + dz * rightZ;
        double cy = dx * upX + dy * upY + dz * upZ;
        double sx = halfW + (cx / cz) * focalLen;
        double sy = halfH - (cy / cz) * focalLen;
        return new double[]{sx, sy, cz};
    }

    /**
     * Projects an axis-aligned 3D bounding box into a 2D screen rectangle {minSX, minSY, maxSX, maxSY, centerDepth},
     * or null if completely behind or off screen.
     */
    public static double[] projectBoxRect(double minX, double minY, double minZ, double maxX, double maxY, double maxZ) {
        if (!frameValid) return null;
        double minSX = Double.MAX_VALUE;
        double minSY = Double.MAX_VALUE;
        double maxSX = -Double.MAX_VALUE;
        double maxSY = -Double.MAX_VALUE;
        int visible = 0;

        for (int ix = 0; ix < 2; ix++) {
            double x = ix == 0 ? minX : maxX;
            for (int iy = 0; iy < 2; iy++) {
                double y = iy == 0 ? minY : maxY;
                for (int iz = 0; iz < 2; iz++) {
                    double z = iz == 0 ? minZ : maxZ;
                    double[] p = project(x, y, z);
                    if (p != null) {
                        visible++;
                        if (p[0] < minSX) minSX = p[0];
                        if (p[0] > maxSX) maxSX = p[0];
                        if (p[1] < minSY) minSY = p[1];
                        if (p[1] > maxSY) maxSY = p[1];
                    }
                }
            }
        }
        if (visible == 0) return null;
        if (maxSX < -20 || minSX > scrW + 20 || maxSY < -20 || minSY > scrH + 20) return null;

        double[] center = toCameraSpace((minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5);
        double depth = Math.max(0.1, center[2]);
        return new double[]{minSX, minSY, maxSX, maxSY, depth};
    }

    /**
     * Draws a full 12-edge 3D wireframe cube with optional translucent inner 2D highlight.
     */
    public static void drawBox3D(GuiGraphics gg, double minX, double minY, double minZ,
                                 double maxX, double maxY, double maxZ, int edgeColor, int fillColor) {
        if (!frameValid || gg == null) return;

        // Fast frustum rejection using box center
        double midX = (minX + maxX) * 0.5;
        double midY = (minY + maxY) * 0.5;
        double midZ = (minZ + maxZ) * 0.5;
        double[] c = toCameraSpace(midX, midY, midZ);
        double radius = Math.max(maxX - minX, Math.max(maxY - minY, maxZ - minZ));
        if (c[2] < -radius) return;

        double[][] v = {
            toCameraSpace(minX, minY, minZ), // 0
            toCameraSpace(maxX, minY, minZ), // 1
            toCameraSpace(maxX, minY, maxZ), // 2
            toCameraSpace(minX, minY, maxZ), // 3
            toCameraSpace(minX, maxY, minZ), // 4
            toCameraSpace(maxX, maxY, minZ), // 5
            toCameraSpace(maxX, maxY, maxZ), // 6
            toCameraSpace(minX, maxY, maxZ)  // 7
        };

        if ((fillColor >>> 24) > 0) {
            double minSX = Double.MAX_VALUE, minSY = Double.MAX_VALUE;
            double maxSX = -Double.MAX_VALUE, maxSY = -Double.MAX_VALUE;
            int vis = 0;
            for (int i = 0; i < 8; i++) {
                if (v[i][2] > NEAR_CLIP) {
                    double sx = halfW + (v[i][0] / v[i][2]) * focalLen;
                    double sy = halfH - (v[i][1] / v[i][2]) * focalLen;
                    if (sx < minSX) minSX = sx;
                    if (sx > maxSX) maxSX = sx;
                    if (sy < minSY) minSY = sy;
                    if (sy > maxSY) maxSY = sy;
                    vis++;
                }
            }
            if (vis >= 4 && maxSX >= 0 && minSX <= scrW && maxSY >= 0 && minSY <= scrH) {
                int fx1 = Math.max(0, (int) Math.round(minSX));
                int fy1 = Math.max(0, (int) Math.round(minSY));
                int fx2 = Math.min(scrW, (int) Math.round(maxSX));
                int fy2 = Math.min(scrH, (int) Math.round(maxSY));
                if (fx2 > fx1 && fy2 > fy1 && (fx2 - fx1) < scrW && (fy2 - fy1) < scrH) {
                    gg.fill(fx1, fy1, fx2, fy2, fillColor);
                }
            }
        }

        for (int[] e : BOX_EDGES) {
            drawCamSpaceSegment(gg, v[e[0]], v[e[1]], edgeColor, 1);
        }
    }

    public static void drawLine3D(GuiGraphics gg, double x1, double y1, double z1,
                                  double x2, double y2, double z2, int color, int thickness) {
        if (!frameValid || gg == null) return;
        drawCamSpaceSegment(gg, toCameraSpace(x1, y1, z1), toCameraSpace(x2, y2, z2), color, thickness);
    }

    private static void drawCamSpaceSegment(GuiGraphics gg, double[] a, double[] b, int color, int thickness) {
        double ax = a[0], ay = a[1], az = a[2];
        double bx = b[0], by = b[1], bz = b[2];

        if (az <= NEAR_CLIP && bz <= NEAR_CLIP) return;
        if (az <= NEAR_CLIP) {
            double t = (NEAR_CLIP - az) / (bz - az);
            ax = ax + t * (bx - ax);
            ay = ay + t * (by - ay);
            az = NEAR_CLIP;
        } else if (bz <= NEAR_CLIP) {
            double t = (NEAR_CLIP - bz) / (az - bz);
            bx = bx + t * (ax - bx);
            by = by + t * (ay - by);
            bz = NEAR_CLIP;
        }

        double sx0 = halfW + (ax / az) * focalLen;
        double sy0 = halfH - (ay / az) * focalLen;
        double sx1 = halfW + (bx / bz) * focalLen;
        double sy1 = halfH - (by / bz) * focalLen;

        drawClippedLine2D(gg, sx0, sy0, sx1, sy1, color, thickness);
    }

    /**
     * Cohen-Sutherland 2D viewport clipping + run-length merged Bresenham rasterizer via GuiGraphics.fill.
     */
    public static void drawClippedLine2D(GuiGraphics gg, double x0, double y0, double x1, double y1, int color, int thickness) {
        if (gg == null || scrW <= 0 || scrH <= 0) return;
        double minX = 0, minY = 0, maxX = scrW - 1, maxY = scrH - 1;
        int out0 = computeOutCode(x0, y0, minX, minY, maxX, maxY);
        int out1 = computeOutCode(x1, y1, minX, minY, maxX, maxY);

        int guard = 0;
        while (guard++ < 10) {
            if ((out0 | out1) == 0) break;
            if ((out0 & out1) != 0) return;

            int out = out0 != 0 ? out0 : out1;
            double x = 0, y = 0;
            double dx = x1 - x0;
            double dy = y1 - y0;

            if ((out & 8) != 0) {        // top (y < minY)
                x = dy != 0 ? x0 + dx * (minY - y0) / dy : x0;
                y = minY;
            } else if ((out & 4) != 0) { // bottom (y > maxY)
                x = dy != 0 ? x0 + dx * (maxY - y0) / dy : x0;
                y = maxY;
            } else if ((out & 2) != 0) { // right (x > maxX)
                y = dx != 0 ? y0 + dy * (maxX - x0) / dx : y0;
                x = maxX;
            } else if ((out & 1) != 0) { // left (x < minX)
                y = dx != 0 ? y0 + dy * (minX - x0) / dx : y0;
                x = minX;
            }

            if (out == out0) {
                x0 = x;
                y0 = y;
                out0 = computeOutCode(x0, y0, minX, minY, maxX, maxY);
            } else {
                x1 = x;
                y1 = y;
                out1 = computeOutCode(x1, y1, minX, minY, maxX, maxY);
            }
        }
        if ((out0 | out1) != 0) return;

        drawLine2D(gg, (int) Math.round(x0), (int) Math.round(y0),
            (int) Math.round(x1), (int) Math.round(y1), color, Math.max(1, thickness));
    }

    private static int computeOutCode(double x, double y, double minX, double minY, double maxX, double maxY) {
        int code = 0;
        if (x < minX) code |= 1;
        else if (x > maxX) code |= 2;
        if (y > maxY) code |= 4;
        else if (y < minY) code |= 8;
        return code;
    }

    public static void drawLine2D(GuiGraphics gg, int x0, int y0, int x1, int y1, int color, int t) {
        int dx = Math.abs(x1 - x0);
        int dy = Math.abs(y1 - y0);

        if (dx == 0) {
            int yMin = Math.min(y0, y1);
            int yMax = Math.max(y0, y1) + t;
            gg.fill(x0, yMin, x0 + t, yMax, color);
            return;
        }
        if (dy == 0) {
            int xMin = Math.min(x0, x1);
            int xMax = Math.max(x0, x1) + t;
            gg.fill(xMin, y0, xMax, y0 + t, color);
            return;
        }

        if (dx >= dy) {
            if (x0 > x1) {
                int tmp = x0; x0 = x1; x1 = tmp;
                tmp = y0; y0 = y1; y1 = tmp;
            }
            int runStartX = x0;
            int prevY = y0;
            double slope = (double) (y1 - y0) / dx;
            for (int x = x0 + 1; x <= x1; x++) {
                int curY = y0 + (int) Math.round((x - x0) * slope);
                if (curY != prevY) {
                    gg.fill(runStartX, prevY, x, prevY + t, color);
                    runStartX = x;
                    prevY = curY;
                }
            }
            gg.fill(runStartX, prevY, x1 + t, prevY + t, color);
        } else {
            if (y0 > y1) {
                int tmp = x0; x0 = x1; x1 = tmp;
                tmp = y0; y0 = y1; y1 = tmp;
            }
            int runStartY = y0;
            int prevX = x0;
            double slope = (double) (x1 - x0) / dy;
            for (int y = y0 + 1; y <= y1; y++) {
                int curX = x0 + (int) Math.round((y - y0) * slope);
                if (curX != prevX) {
                    gg.fill(prevX, runStartY, prevX + t, y, color);
                    runStartY = y;
                    prevX = curX;
                }
            }
            gg.fill(prevX, runStartY, prevX + t, y1 + t, color);
        }
    }
}
