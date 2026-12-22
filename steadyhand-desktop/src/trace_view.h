#pragma once
#include <QWidget>

#include <vector>

#include "core/steady_pointer.h"

/** The last second of movement: the hand in orange, the steadied cursor in teal. */
class TraceView : public QWidget {
public:
    explicit TraceView(QWidget* parent);
    void show(std::vector<steady::TrailPoint> trail);

protected:
    void paintEvent(QPaintEvent*) override;

private:
    std::vector<steady::TrailPoint> trail_;
};
