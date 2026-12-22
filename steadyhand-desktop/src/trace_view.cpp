#include "trace_view.h"

#include <QPainter>

#include "theme.h"

TraceView::TraceView(QWidget* parent) : QWidget(parent) { setFixedHeight(80); }

void TraceView::show(std::vector<steady::TrailPoint> trail) {
    if (trail.empty() && trail_.empty()) return;
    trail_ = std::move(trail);
    update();
}

void TraceView::paintEvent(QPaintEvent*) {
    if (trail_.size() < 2) return;
    // The steadied cursor stays in the middle and the path trails behind it.
    constexpr double kZoom = 0.6;
    const steady::Point centre = trail_.back().steady;
    QPainter painter(this);
    painter.setRenderHint(QPainter::Antialiasing);
    const auto line = [&](steady::Point steady::TrailPoint::*path, const QColor& color, double width) {
        QPolygonF points;
        for (const auto& p : trail_)
            points << QPointF(this->width() / 2.0 + ((p.*path).x - centre.x) * kZoom, height() / 2.0 + ((p.*path).y - centre.y) * kZoom);
        painter.setPen(QPen(color, width, Qt::SolidLine, Qt::RoundCap, Qt::RoundJoin));
        painter.drawPolyline(points);
    };
    line(&steady::TrailPoint::hand, theme::kRaw, 2);
    line(&steady::TrailPoint::steady, theme::kSteady, 4);
}
