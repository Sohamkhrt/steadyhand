#pragma once
#include <QColor>

/** The same colours as the SteadyHand web app and extension (tokens.css). */
namespace theme {
constexpr QColor kBackground(0x1c, 0x23, 0x29);
constexpr QColor kSurface(0x27, 0x30, 0x38);
constexpr QColor kPrimary(0x45, 0xe0, 0xc4);
constexpr QColor kRaw(0xff, 0x9d, 0x42);
constexpr QColor kSteady = kPrimary;

constexpr char kStyle[] = R"(
#window { background: #1c2329; }
#panel { background: #273038; }
QLabel { color: #eef2f4; font-size: 16px; }
QLabel#headline { font-size: 20px; font-weight: 600; }
QLabel[quiet="true"] { color: #a3b1bb; font-size: 14px; }
QPushButton {
    background: #35414a; color: #eef2f4; border: 2px solid #35414a; border-radius: 8px;
    font-size: 14px; padding: 0 8px; min-height: 40px; outline: none;
}
QPushButton:hover, QPushButton:pressed { background: #42505b; border-color: #42505b; }
QPushButton#toggle { font-size: 20px; font-weight: 600; min-height: 50px; }
QPushButton#quit { font-size: 16px; }
QPushButton#toggle:!checked { background: #45e0c4; border-color: #45e0c4; color: #08231f; }
QPushButton#toggle:!checked:hover { background: #74ecd6; border-color: #74ecd6; }
QPushButton[choice="off"]:checked { background: #eef2f4; border-color: #eef2f4; color: #1c2329; }
QPushButton[choice="auto"]:checked { background: #45e0c4; border-color: #45e0c4; color: #08231f; }
QPushButton[choice="practice"]:checked { background: #ff9d42; border-color: #ff9d42; color: #2b1600; }
QPushButton:focus, QPushButton#toggle:focus, QPushButton[choice]:checked:focus { border-color: #eef2f4; }
QPushButton[choice="off"]:checked:focus { border-color: #45e0c4; }
QSlider { min-height: 36px; }
QSlider::groove:horizontal { background: #56656f; height: 6px; border-radius: 3px; }
QSlider::handle:horizontal { background: #eef2f4; width: 14px; margin: -12px 0; border-radius: 6px; }
QSlider::handle:horizontal:focus { background: #45e0c4; }
)";
}  // namespace theme
