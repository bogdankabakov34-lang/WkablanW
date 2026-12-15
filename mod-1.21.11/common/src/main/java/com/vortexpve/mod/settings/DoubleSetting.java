package com.vortexpve.mod.settings;

import java.util.Locale;

public class DoubleSetting extends Setting {
    private double value;
    private final double min;
    private final double max;
    private final double step;

    public DoubleSetting(String key, String name, String description, double defaultValue, double min, double max, double step) {
        super(key, name, description);
        this.min = min;
        this.max = max;
        this.step = step > 0 ? step : 0.1;
        set(defaultValue);
    }

    public double get() {
        return value;
    }

    public int getInt() {
        return (int) Math.round(value);
    }

    public float getFloat() {
        return (float) value;
    }

    public double getMin() {
        return min;
    }

    public double getMax() {
        return max;
    }

    public double getNormalized() {
        if (max <= min) return 0.0;
        return Math.max(0.0, Math.min(1.0, (value - min) / (max - min)));
    }

    public void setNormalized(double ratio) {
        double clamped = Math.max(0.0, Math.min(1.0, ratio));
        set(min + clamped * (max - min));
    }

    public void set(double val) {
        double clamped = Math.max(min, Math.min(max, val));
        double snapped = Math.round(clamped / step) * step;
        this.value = Math.max(min, Math.min(max, snapped));
    }

    public String getFormatted() {
        if (step >= 1.0) {
            return Integer.toString(getInt());
        }
        return String.format(Locale.ROOT, "%.1f", value);
    }

    @Override
    public String serialize() {
        return Double.toString(value);
    }

    @Override
    public void deserialize(String raw) {
        if (raw == null) return;
        try {
            set(Double.parseDouble(raw.trim()));
        } catch (NumberFormatException ignored) {}
    }
}
