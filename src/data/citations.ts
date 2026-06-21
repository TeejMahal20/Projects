// ---------------------------------------------------------------------------
// Sources the methodology in this tool rests on. Surfaced in-app (Sources panel)
// so claims are traceable, per the build prompt. See NOTES.md for the longer
// research brief and the skepticism flags (e.g. IPQI is NOT a synonym for SPC).
// ---------------------------------------------------------------------------

export interface Citation {
  id: string;
  ref: string;
  url?: string;
  supports: string; // what in this tool it backs up
}

export const citations: Citation[] = [
  {
    id: "shi2023",
    ref: "Shi, J. (2023). In-process quality improvement: Concepts, methodologies, and applications. IISE Transactions, 55(1), 2–21. DOI 10.1080/24725854.2022.2059725.",
    url: "https://www.tandfonline.com/doi/full/10.1080/24725854.2022.2059725",
    supports:
      "The IPQI framing itself: closing the loop with root-cause diagnosis (beyond change detection), automatic in-process compensation (beyond off-line adjustment), and defect prevention (beyond inspection).",
  },
  {
    id: "jinshi1999",
    ref: "Jin, J., & Shi, J. (1999). State Space Modeling of Sheet Metal Assembly for Dimensional Control. ASME J. Manufacturing Science and Engineering, 121(4), 756–762.",
    url: "https://asmedigitalcollection.asme.org/manufacturingscience/article-abstract/121/4/756/434953/",
    supports: "Origin of the SoV state-space model x_k = A x_{k-1} + B u_k + w_k; y_k = C x_k + v_k.",
  },
  {
    id: "shi2007book",
    ref: "Shi, J. (2007). Stream of Variation Modeling and Analysis for Multistage Manufacturing Processes. CRC Press. ISBN 9780849321511.",
    url: "https://www.routledge.com/p/book/9780849321511",
    supports: "The SoV state-space model and its multistage analysis (the spine of this tool).",
  },
  {
    id: "liushi2010",
    ref: "Liu, J., & Shi, J. (2010). Variation reduction for multistage manufacturing processes: a comparison survey of SPC vs SoV methodologies. Quality and Reliability Engineering International, 26(7), 645–661. DOI 10.1002/qre.1148.",
    url: "https://onlinelibrary.wiley.com/doi/abs/10.1002/qre.1148",
    supports:
      "The SPC-vs-SoV distinction and the KCC (process input u) → KPC (measured output y) mapping; SoV matrices derived from product/process design (first principles), not trained from KPC data alone.",
  },
  {
    id: "ding2002fault",
    ref: "Ding, Y., Ceglarek, D., & Shi, J. (2002). Fault Diagnosis of Multistage Manufacturing Processes by Using a State Space Approach. ASME J. Manufacturing Science and Engineering, 124(2), 313–322.",
    url: "https://asmedigitalcollection.asme.org/manufacturingscience/article-abstract/124/2/313/462054/",
    supports: "Diagnosing root cause by matching the multivariate variation pattern (fault signature) across measurements.",
  },
  {
    id: "zhou2003diag",
    ref: "Zhou, S., Ding, Y., Chen, Y., & Shi, J. (2003). Diagnosability Study of Multistage Manufacturing Processes Based on Linear Mixed-Effects Models. Technometrics, 45(4), 312–325.",
    url: "https://www.tandfonline.com/doi/abs/10.1198/004017003000000131",
    supports: "Diagnosability ~ observability; aliasing when fault signatures are linearly dependent → motivates sensor allocation.",
  },
  {
    id: "ceglarek1996",
    ref: "Ceglarek, D., & Shi, J. (1996). Fixture Failure Diagnosis for Autobody Assembly Using Pattern Recognition. ASME J. Engineering for Industry, 118(1), 55–66.",
    url: "https://asmedigitalcollection.asme.org/manufacturingscience/article-abstract/118/1/55/418968/",
    supports: "Pattern/PCA-based fault diagnosis: each fixture fault leaves a determinable spatial signature.",
  },
  {
    id: "zhou2003dmv",
    ref: "Zhou, S., Huang, Q., & Shi, J. (2003). State space modeling of dimensional variation propagation in multistage machining using differential motion vectors. IEEE T. Robotics and Automation, 19(2), 296–309.",
    url: "https://ieeexplore.ieee.org/document/1192159",
    supports: "Extension of SoV to machining (variation propagation across stations).",
  },
  {
    id: "aiagvda2019",
    ref: "AIAG & VDA (2019). FMEA Handbook (1st ed.).",
    url: "https://www.aiag.org/quality/automotive-core-tools/fmea",
    supports: "PFMEA → Control Plan; Action Priority (High/Medium/Low) replacing the RPN score, Severity-dominant.",
  },
  {
    id: "aiagmsa",
    ref: "AIAG (2010). Measurement Systems Analysis (MSA) Reference Manual, 4th ed.",
    url: "https://www.aiag.org/quality/automotive-core-tools/msa",
    supports: "Gauge R&R acceptance bands (%GRR <10 / 10–30 / >30) and ndc ≥ 5.",
  },
  {
    id: "aiagspc",
    ref: "AIAG (2005). Statistical Process Control (SPC) Reference Manual, 2nd ed.; process-capability conventions.",
    url: "https://www.aiag.org/quality/automotive-core-tools/spc",
    supports: "Cp/Cpk/Pp/Ppk definitions and capability thresholds (Cpk ≥ 1.33 / 1.67).",
  },
];
