#pragma once
#include <QWidget>

/** The ring that fills around the cursor before an auto-click. Clicks pass through it. */
class DwellRing : public QWidget {
public:
    DwellRing();
    /** Progress from 0 to 1. Zero hides the ring. */
    void show(double progress);

protected:
    void paintEvent(QPaintEvent*) override;

private:
    double progress_ = 0;
};
