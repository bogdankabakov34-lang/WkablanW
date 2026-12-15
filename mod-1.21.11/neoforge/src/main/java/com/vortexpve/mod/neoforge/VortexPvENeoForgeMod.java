package com.vortexpve.mod.neoforge;

import com.vortexpve.mod.VortexClient;
import com.vortexpve.mod.VortexConstants;
import com.vortexpve.mod.gui.VortexHudRenderer;
import com.vortexpve.mod.util.WorldProjection;
import net.neoforged.api.distmarker.Dist;
import net.neoforged.bus.api.IEventBus;
import net.neoforged.fml.common.Mod;
import net.neoforged.neoforge.client.event.ClientTickEvent;
import net.neoforged.neoforge.client.event.InputEvent;
import net.neoforged.neoforge.client.event.RegisterClientCommandsEvent;
import net.neoforged.neoforge.client.event.RegisterKeyMappingsEvent;
import net.neoforged.neoforge.client.event.RenderGuiEvent;
import net.neoforged.neoforge.client.event.ViewportEvent;
import net.neoforged.neoforge.common.NeoForge;

@Mod(value = VortexConstants.MOD_ID, dist = Dist.CLIENT)
public final class VortexPvENeoForgeMod {
    public VortexPvENeoForgeMod(IEventBus modEventBus) {
        modEventBus.addListener(RegisterKeyMappingsEvent.class, e -> e.register(VortexClient.getOrCreateMenuKey()));
        NeoForge.EVENT_BUS.addListener(ClientTickEvent.Post.class, e -> VortexClient.onClientTick());
        NeoForge.EVENT_BUS.addListener(InputEvent.Key.class, e -> VortexClient.onRawKey(e.getKey(), e.getAction()));
        NeoForge.EVENT_BUS.addListener(RegisterClientCommandsEvent.class, e -> VortexClient.registerClientCommands(e.getDispatcher()));
        NeoForge.EVENT_BUS.addListener(ViewportEvent.ComputeCameraAngles.class, e ->
            WorldProjection.onCameraAngles(e.getCamera(), e.getYaw(), e.getPitch(), e.getRoll()));
        NeoForge.EVENT_BUS.addListener(ViewportEvent.ComputeFov.class, e ->
            WorldProjection.onComputeFov(e.getFOV(), e.usedConfiguredFov()));
        NeoForge.EVENT_BUS.addListener(RenderGuiEvent.Post.class, e -> VortexHudRenderer.render(e.getGuiGraphics()));
    }
}
