#include "dwell_ring.h"

#include <QCursor>
#include <QPainter>

#include <algorithm>

#include "platform.h"
#include "theme.h"

namespace {
constexpr int kSize = 56, kInset = 6, kBand = 9;
}

DwellRing::DwellRing()
    : QWidget(nullptr, Qt::Tool | Qt::FramelessWindowHint | Qt::WindowStaysOnTopHint | Qt::WindowTransparentForInput |
                           Qt::WindowDoesNotAcceptFocus | Qt::NoDropShadowWindowHint | Qt::BypassWindowManagerHint) {
    setAttribute(Qt::WA_TranslucentBackground);
    setAttribute(Qt::WA_ShowWithoutActivating);
    setAttribute(Qt::WA_MacAlwaysShowToolWindow);
    setFixedSize(kSize, kSize);
#ifdef Q_OS_LINUX
    // Without a compositor the see-through parts would be black, so cut them away.
    const int outer = kInset - kBand / 2 - 1, inner = kInset + kBand / 2 + 1;
    setMask(QRegion(rect().adjusted(outer, outer, -outer, -outer), QRegion::Ellipse) -
            QRegion(rect().adjusted(inner, inner, -inner, -inner), QRegion::Ellipse));
#endif
    platform::keepOnTop(this);
}

void DwellRing::show(double progress) {
    progress_ = std::min(1.0, progress);
    if (progress <= 0) {
        hide();
        return;
    }
    move(QCursor::pos() - QPoint(kSize / 2, kSize / 2));
    if (!isVisible()) {
        setVisible(true);
        raise();
    }
    update();
}

void DwellRing::paintEvent(QPaintEvent*) {
    QPainter painter(this);
    painter.setRenderHint(QPainter::Antialiasing);
    const QRectF circle = QRectF(rect()).adjusted(kInset, kInset, -kInset, -kInset);
    // A dark band under the bright arc keeps it visible on any background.
    QColor band = theme::kBackground;
    band.setAlpha(210);
    painter.setPen(QPen(band, kBand));
    painter.drawEllipse(circle);
    painter.setPen(QPen(theme::kPrimary, 5, Qt::SolidLine, Qt::FlatCap));
    painter.drawArc(circle, 90 * 16, int(-360 * 16 * progress_));
}
