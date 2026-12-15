package com.vortexpve.mod.forge;

import com.vortexpve.mod.VortexConstants;
import net.minecraftforge.api.distmarker.Dist;
import net.minecraftforge.fml.common.Mod;
import net.minecraftforge.fml.javafmlmod.FMLJavaModLoadingContext;
import net.minecraftforge.fml.loading.FMLEnvironment;

@Mod(VortexConstants.MOD_ID)
public final class VortexPvEForgeMod {
    public VortexPvEForgeMod(FMLJavaModLoadingContext context) {
        if (FMLEnvironment.dist == Dist.CLIENT) {
            VortexForgeClientInit.init();
        }
    }
}
