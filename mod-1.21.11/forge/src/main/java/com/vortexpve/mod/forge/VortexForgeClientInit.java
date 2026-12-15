package com.vortexpve.mod.forge;

import com.vortexpve.mod.VortexClient;
import com.vortexpve.mod.VortexConstants;
import com.vortexpve.mod.gui.VortexHudRenderer;
import com.vortexpve.mod.util.WorldProjection;
import net.minecraft.resources.Identifier;
import net.minecraftforge.client.event.AddGuiOverlayLayersEvent;
import net.minecraftforge.client.event.InputEvent;
import net.minecraftforge.client.event.RegisterClientCommandsEvent;
import net.minecraftforge.client.event.RegisterKeyMappingsEvent;
import net.minecraftforge.client.event.ViewportEvent;
import net.minecraftforge.event.TickEvent;

public final class VortexForgeClientInit {
    private VortexForgeClientInit() {}

    public static void init() {
        RegisterKeyMappingsEvent.BUS.addListener(e -> e.register(VortexClient.getOrCreateMenuKey()));
        TickEvent.ClientTickEvent.Post.BUS.addListener(e -> VortexClient.onClientTick());
        InputEvent.Key.BUS.addListener(e -> VortexClient.onRawKey(e.getKey(), e.getAction()));
        RegisterClientCommandsEvent.BUS.addListener(e -> VortexClient.registerClientCommands(e.getDispatcher()));
        ViewportEvent.ComputeCameraAngles.BUS.addListener(e ->
            WorldProjection.onCameraAngles(e.getCamera(), e.getYaw(), e.getPitch(), e.getRoll()));
        ViewportEvent.ComputeFov.BUS.addListener(e ->
            WorldProjection.onComputeFov(e.getFOV(), e.usedConfiguredFov()));
        AddGuiOverlayLayersEvent.BUS.addListener(e -> e.getLayeredDraw().add(
            Identifier.fromNamespaceAndPath(VortexConstants.MOD_ID, "hud"),
            (gg, dt) -> VortexHudRenderer.render(gg)
        ));
    }
}
