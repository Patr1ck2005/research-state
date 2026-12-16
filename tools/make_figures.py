"""Draw deterministic, synthetic experiments for the fictional lab (no observations)."""
import io
from pathlib import Path
from zlib import crc32

import matplotlib as mpl
mpl.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.colors import LinearSegmentedColormap
import numpy as np
from PIL import Image
import yaml

ROOT = Path(__file__).resolve().parents[1]
LAB = ROOT / "examples/lab"
IMAGES = ROOT / "demo/images"


def bell(x, center, spread):
    return np.exp(-0.5 * ((x - center) / spread) ** 2)


def draw(topic, ax, palette, rng):
    """Each experiment uses local distance/time, never geographic coordinates."""
    ink, light, other = palette
    x = np.linspace(0, 1, 301)
    t = x * 24

    def labels(title, horizontal, vertical):
        ax.set_title(title, loc="left")
        ax.set(xlabel=horizontal, ylabel=vertical)

    def curves(title, horizontal, vertical, u, a, b, names, *, scatter=False):
        labels(title, horizontal, vertical)
        for color, v, name in zip((ink, other), (a, b), names):
            ax.plot(u, v, color=color, label=name)
            if scatter:
                ix = np.arange(3, len(v), 9)
                scale = np.ptp(v) * .045
                ax.scatter(u[ix], v[ix] + rng.normal(0, scale, len(ix)),
                           facecolors="none", edgecolors=color)
        ax.legend(frameon=False)
        ax.grid(axis="y", alpha=.25)

    def section(title, horizontal, vertical, unit, u, v, z):
        labels(title, horizontal, vertical)
        cmap = LinearSegmentedColormap.from_list("section", ["white", light, ink])
        mesh = ax.pcolormesh(u, v, z, cmap=cmap, shading="auto", rasterized=True)
        ax.contour(u, v, z, levels=7, colors="white", linewidths=.6)
        ax.figure.colorbar(mesh, ax=ax, label=unit)

    def profile(title, horizontal, vertical, a, b, depth, names):
        labels(title, horizontal, vertical)
        ax.plot(a, depth, label=names[0], color=ink)
        ax.plot(b, depth, label=names[1], color=other)
        ax.fill_betweenx(depth, a, b, color=light, alpha=.3)
        ax.invert_yaxis()
        ax.legend(frameon=False)

    # Ice, brine and waves.
    if topic == "floe-edge":
        f = .04 + .21*x
        swell = 2.5*bell(f,.084,.012) + 1.8*bell(f,.126,.018) + .24*bell(f,.18,.025)
        curves("Swell spectra across the ice edge", "Frequency (Hz)", "Elevation density (m² Hz⁻¹)",
               f, swell, swell*np.exp(-25*f**2)*(1-.75*bell(f,.125,.009)), ["Incident", "2 km into ice"])
    elif topic == "brine-gate":
        p = 12*x
        curves("Through-flow in growing sea ice", "Brine volume (%)", "Flow rate (mL min⁻¹)",
               p, .22*np.maximum(p-4,0)**1.7, .22*np.maximum(p-6,0)**1.7,
               ["Open wall", "Sealed wall"], scatter=True)
    elif topic == "pond-drain":
        u,v = np.meshgrid(90*x,60*x)
        z = sum(h*bell(u,a,b)*bell(v,c,d) for h,a,b,c,d in
                [(.35,26,11,38,7),(.18,46,9,30,11),(.27,64,8,19,6),(.17,72,6,42,8),(.21,17,5,14,4)])
        section("Melt ponds before drainage", "Along floe (m)", "Across floe (m)", "Water depth (m)",
                u,v,np.maximum(0,z-.055+.009*np.sin(u*.6)*np.cos(v*.7)))
    elif topic == "lead-freeze":
        u = 10*x
        curves("Growth across a freezing lead", "Distance from edge (m)", "New ice thickness (cm)",
               u, 4+3*np.exp(-u)+2*np.exp(u-10), 6+5*np.exp(-u)+2*np.exp(u-10)-1.4*bell(u,8,1),
               ["First night", "Second night"], scatter=True)
    elif topic == "ridge-keel":
        u = x*60-30
        labels("Sail and keel of a pressure ridge", "Cross-ridge distance (m)", "Height above water (m)")
        top = .3+2.2*bell(u,-4,4)+.09*rng.normal(size=x.size)
        base = -1.4-7*bell(u,1,8)-2*bell(u,10,4)+.16*rng.normal(size=x.size)
        ax.fill_between(u,base,top,facecolor=light,edgecolor=ink)
        ax.axhline(0,color=other,label="Waterline")
        ax.legend(frameon=False)
    elif topic == "snow-flood":
        u,v = np.meshgrid(t,12*x)
        z = 18/(1+np.exp(-(u-3-v*1.25))) * (1+.12*np.cos(v*3))
        section("Flooding beneath snow", "Time (h)", "Distance from crack (m)", "Salinity (g kg⁻¹)",u,v,z)
    elif topic == "ice-drift":
        labels("Inertial drift after wind rotation", "Eastward offset (km)", "Northward offset (km)")
        for rate, name, c in [(1.1,"Free drift",ink),(3.5,"Repeated contact",other)]:
            radius = 2*np.exp(-rate*x)
            ax.plot(radius*np.cos(t),radius*np.sin(t),label=name,color=c)
        ax.set_aspect("equal",adjustable="datalim")
        ax.legend(frameon=False)

    # Tides and estuarine exchange.
    elif topic == "salt-front":
        u,v = np.meshgrid(t,36*x)
        front = 17+7*np.sin(u*np.pi/6.2)+2*np.sin(u*np.pi/3.1)
        section("Salt intrusion over two tides","Time (h)","Upstream distance (km)","Salinity (g kg⁻¹)",
                u,v,32/(1+np.exp((v-front)/2.1)))
    elif topic == "surge-lag":
        curves("Surge timing at a bifurcation","Time (h)","Residual level (m)",t,
               1.5*bell(t,10,2.6)+.28*bell(t,17,2),1.26*bell(t,13,3.4),["Deep channel","Shallow channel"])
    elif topic == "flat-pulse":
        u = x*40
        curves("Onset of tidal inundation","Time since first wetting (min)","Water depth (cm)",u,
               .7*u+7*np.tanh(u/3), np.maximum(0,.8*(u-7))+4*bell(u,17,2),
               ["Creek bank","Behind crest"],scatter=True)
    elif topic == "tidal-bore":
        u,v = np.meshgrid(60*x,16*x)
        section("Tidal front steepening upstream","Time (min)","Channel distance (km)","Water level (m)",
                u,v,.65+.55*np.tanh((u-7-2.6*v)/(8-.41*v)))
    elif topic == "marsh-creek":
        a = 2*np.pi*x
        curves("Marsh storage during ebb","Tidal level (m)","Seaward flow (m³ s⁻¹)",1.1+np.cos(a),
               4*np.sin(a)+2.8*bell(a,2.5,.26), 3.9*np.sin(a),["Marsh creek","Bare flat"])
    elif topic == "shelf-echo":
        u = 80*x
        curves("Migration of a tidal node","Along-channel distance (km)","Tidal amplitude (m)",u,
               np.abs(1+.85*np.exp(7j*x)),np.abs(1+.85*np.exp(7j*x+1.2)),["Phase 0","Phase +1.2 rad"])
    elif topic == "barrier-flush":
        u = 12.4*x
        curves("Water retained after two tides","Opening phase (h)","Initial tracer remaining (%)",u,
               70+17*np.cos(2*np.pi*x)+5*np.sin(4*np.pi*x),65+10*np.cos(2*np.pi*x+.4),
               ["Single opening","Split opening"],scatter=True)

    # Sediment motion and bed structures.
    elif topic == "sand-wave":
        u,v = np.meshgrid(24*x,8*x)
        phase = 1.7*u-1.1*v+.35*np.sin(v*2)
        section("Bedform migration under reversing flow","Flume distance (m)","Time (h)","Bed height (cm)",
                u,v,4*np.sin(phase)+1.1*np.sin(2*phase))
    elif topic == "mud-memory":
        s = 2*x
        curves("Erosion after consolidation","Bed shear stress (Pa)","Suspended sediment (g L⁻¹)",s,
               2.1*np.maximum(s-.45,0)**1.5,2.4*np.maximum(s-.94,0)**1.4,["1 h rest","12 h rest"],scatter=True)
    elif topic == "floc-break":
        u = 150*x
        curves("Floc breakup and recovery","Shear rate (s⁻¹)","Median floc diameter (µm)",u,
               75+215*bell(u,45,34),75+112*bell(u,36,30),["Increasing shear","Decreasing shear"],scatter=True)
    elif topic == "delta-lobe":
        u,v = np.meshgrid(4*x,2*x)
        ridge = 1.5-.6*np.sin(.9*u)-.4*bell(u,3.4,.4)
        z = .6*bell(v,ridge,.12)*bell(u,2.6,1.2)+.4*bell(v,.24*u,.13)*bell(u,2,.8)
        section("Sediment pathways at a spit tip","Alongshore (km)","Offshore (km)","Tracer mass (g m⁻²)",u,v,z)
    elif topic == "storm-layer":
        size = 500*x
        curves("Reworking of a storm layer","Grain diameter (µm)","Mass fraction per bin (%)",size,
               6*bell(size,105,28)+4*bell(size,265,44),4.2*bell(size,176,81),["Fresh layer","Reworked layer"])
    elif topic == "plume-settle":
        u,v = np.meshgrid(6*x,x)
        z = bell(v,.64-.018*u,.05+.01*u)*np.exp(-u/6)
        z += .5*bell(v,.48,.14)*bell(u,3.6,1.1)*np.sin(5*u+1.4*v)**6
        section("Sediment fingers below a plume","Tank distance (m)","Height (m)","Concentration (g L⁻¹)",u,v,z)
    elif topic == "dune-trap":
        u = 20*x
        curves("Sand capture behind grass","Distance downwind (m)","Sand mass (g m⁻²)",u,
               80*bell(u,4,1.9)+6,44*bell(u,9,3)+5,["Dense belt","Sparse belt"],scatter=True)

    # Coastal carbon.
    elif topic == "kelp-export":
        profile("Kelp export at the bay mouth","Carbon flux (g m⁻² h⁻¹)","Depth (m)",
                .2+2.8*np.exp(-8*x),.4+1.7*bell(x,.9,.14),12*x,["Large blades","Fine debris"])
    elif topic == "peat-burial":
        profile("Peat carbon retention","Carbon remaining (%)","Burial depth (cm)",
                90-42*np.exp(-5*x)-24*bell(x,.55,.09),94-37*np.exp(-7*x),60*x,["Root zone","Root exclusion"])
    elif topic == "methane-pulse":
        u = 80*x
        spikes = sum(h*bell(u,b,.75) for b,h in [(21,11),(27,18),(32,8),(44,13),(52,4)])
        curves("Methane release during drawdown","Time (min)","Methane flux (mg C m⁻² h⁻¹)",u,
               1+spikes+2*x,1+4*bell(u,46,14),["Rapid drawdown","Slow drawdown"])
    elif topic == "pore-carbon":
        u = 12.4*x
        q = -np.sin(2*np.pi*x)
        curves("Dissolved carbon exchange","Tidal phase (h)","Net carbon flux (g m⁻² h⁻¹)",u,
               q*(1+2*bell(u,10.8,1.1)),1.5*q,["Paired samples","Mean concentration"])
        ax.axhline(0,color=light)
    elif topic == "bloom-sink":
        u = 18*x-4
        curves("Particle export after a bloom","Days from bloom midpoint","Carbon flux (mg m⁻² d⁻¹)",u,
               30+270*bell(u,1,1.8),26+172*bell(u,5,2.2),["20 m trap","60 m trap"],scatter=True)
    elif topic == "oyster-budget":
        u = x*100
        labels("Reef carbon balance","Old shells excluded (%)","Net retention (g C m⁻² yr⁻¹)")
        balance = 44-69*x
        ax.fill_between(u,balance-17,balance+17,color=light,alpha=.4,label="Sensitivity interval")
        ax.plot(u,balance,color=ink,label="Net balance")
        ax.axhline(0,color=other)
        ax.legend(frameon=False)
    elif topic == "wrack-rain":
        u = 40*x
        curves("Leaching from stranded algae","Cumulative rainfall (mm)","Dissolved carbon (mg L⁻¹)",u,
               7+78*np.exp(-5*x),7+26*np.exp(-3*x),["First rain","Second rain"],scatter=True)

    # Permafrost and coastal deformation.
    elif topic == "thaw-cliff":
        u = x*8
        profile("Undercutting of a frozen bluff","Retreat (m)","Depth below cliff top (m)",
                .25+.45*bell(u,7,1),.3+2.7*bell(u,6.8,.7),u,["Before waves","Before failure"])
    elif topic == "talik-window":
        u,v = np.meshgrid(180*x,4*x)
        z = 1.5-9*np.exp(-v/(.12+.006*u))*np.sin(.014*u)-4*np.exp((v-4)/.75)
        section("Winter cooling beneath a pond","Time since freeze-up (d)","Depth below bed (m)","Temperature (°C)",u,v,z)
        ax.invert_yaxis()
    elif topic == "wedge-crack":
        u = 12*x
        curves("Thermal cracking of ice wedges","Ground cooling (°C d⁻¹)","Crack opening (mm)",u,
               .8*np.maximum(u-4,0)**1.1,.66*np.maximum(u-7,0)**1.1,["Thin snow","Thick snow"],scatter=True)
    elif topic == "active-layer":
        u = x*85
        curves("Probing bias in stony ground","Stone cover (%)","Depth bias (cm)",u,
               -24*x**1.3, 7*x**.65,["First refusal","Deepest repeat"],scatter=True)
        ax.axhline(0,color=light)
    elif topic == "brine-thaw":
        curves("Settlement after salt intrusion","Time (h)","Settlement (mm)",t,
               3*x+16/(1+np.exp(-(t-9)/1.4)),9*x**1.5,["Saline pulse","Fresh pulse"],scatter=True)
    elif topic == "lake-drain":
        u,v = np.meshgrid(800*x,12*x)
        z = .4+1.2*np.exp(-u/180)+.8*bell(u,530,55)+.5*bell(u,690,35)+.11*v
        section("Refreezing of a drained lake bed","Distance from shore (m)","Years since drainage",
                "Frozen thickness (m)",u,v,z)
    elif topic == "heave-loop":
        p = 2*np.pi*x
        curves("Seasonal ground displacement","Frozen depth (m)","Surface displacement (cm)",.8*(1-np.cos(p)),
               4*(1-np.cos(p))+.9*np.sin(p)-1.4*x,3*(1-np.cos(p))+.7*np.sin(p)-.6*x,["Deep anchor","Shallow anchor"])

    # Turbulence, fronts and water renewal.
    elif topic == "sill-mix":
        u,v = np.meshgrid(12*x,160*x)
        z = -9+2.8*bell(v,28+10*u,11)*bell(u,4,4)+1.4*bell(v,18,12)+.3*np.sin(u*6+v*.2)
        section("Internal tide above a sill","Distance from sill (km)","Height above bed (m)",
                "log₁₀ dissipation (W kg⁻¹)",u,v,z)
    elif topic == "staircase":
        def layers(boundaries):
            return sum(.45*np.tanh((x-b)/.008) for b in boundaries)
        profile("Merger of thermohaline layers","Temperature (°C)","Depth (m)",
                layers([.18,.41,.55,.8]),layers([.18,.48,.48,.8]),40+80*x,["Before","After"])
    elif topic == "wind-burst":
        u,v = np.meshgrid(36*x,80*x)
        h = 15+32/(1+np.exp(-(u-16)/3))
        section("Mixed-layer deepening after wind","Elapsed time (h)","Depth (m)","Temperature (°C)",
                u,v,5+5/(1+np.exp((v-h)/3))-.04*u)
        ax.invert_yaxis()
    elif topic == "eddy-rim":
        u,v = np.meshgrid(32*x,20*x)
        filament = 10+3.1*np.sin(u/4)+1.4*np.cos(u/2)
        section("Cold filament along an eddy rim","Along front (km)","Across front (km)",
                "Temperature (°C)",u,v,12-5*bell(v,filament,2.8-.067*u)+.35*np.cos(v/3+u/5))
    elif topic == "ice-cavity":
        u,v = np.meshgrid(30*x,180*x)
        z = bell(v,47+26*np.sin(u/7),22)*(.85+.15*np.cos(u*1.4))*np.exp(-u/24)
        section("Warm intrusion below an ice shelf","Distance into cavity (km)","Height above bed (m)",
                "Thermal excess (°C)",u,v,z)
    elif topic == "shear-patch":
        u,v = np.meshgrid(12*x,60*x)
        z = -9+sum(3*bell(u,a,b)*bell(v,c,4) for a,b,c in [(2,.6,35),(4,1,23),(6,1.5,42),(9,.8,18)])
        section("Turbulent patches in weak stratification","Time (h)","Depth (m)",
                "log₁₀ dissipation (W kg⁻¹)",u,v,z+.22*np.cos(v*1.7+u*2))
        ax.invert_yaxis()
    elif topic == "fjord-renew":
        profile("Oxygen renewal in a deep basin","Dissolved oxygen (mg L⁻¹)","Depth (m)",
                9-7*x**.6,9-7*x**.6+4*bell(x,.91,.17),260*x,["Before inflow","After inflow"])
    else:
        raise ValueError(f"No synthetic experiment for {topic}")


def main():
    IMAGES.mkdir(parents=True, exist_ok=True)
    categories = yaml.safe_load((LAB / "lab.yaml").read_text(encoding="utf-8"))["categories"]
    colors = {c["id"]: (c["color"], c["nightColor"]) for c in categories}
    mpl.rcdefaults()
    # The two line colours and the light ramp come from the lab's supplied map palette.
    for card in sorted((LAB / "topics").glob("*/README.md")):
        meta = yaml.safe_load(card.read_text(encoding="utf-8").split("---", 2)[1])
        key = meta["id"]
        ink, light = colors[meta["categories"][0]]
        other = colors["sand" if ink != colors["sand"][0] else "ice"][0]
        rng = np.random.default_rng(crc32(key.encode()))
        fig, ax = plt.subplots(figsize=(8, 5.5), dpi=200, layout="constrained")
        draw(key, ax, (ink, light, other), rng)
        ax.set_title("Synthetic", loc="right", color=ink)
        buf = io.BytesIO()
        fig.savefig(buf, format="png", metadata={"Software": None})
        plt.close(fig)
        image = card.parent / meta["cover"]
        image.parent.mkdir(exist_ok=True)
        image.write_bytes(buf.getvalue())
        (IMAGES / f"{key}.png").write_bytes(buf.getvalue())
        with Image.open(buf) as full:
            for width in (192, 512):
                height = round(full.height * width / full.width)
                full.resize((width, height), Image.Resampling.LANCZOS).save(IMAGES / f"{key}-{width}.png")
    print(f"Rendered {len(list((LAB / 'topics').glob('*/README.md')))} synthetic figures with previews.")


if __name__ == "__main__":
    main()
