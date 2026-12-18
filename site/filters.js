(function (global) {
  "use strict";

  /**
   * Populate a <select> element safely using textContent.
   */
  function populateSelect(selectEl, values, allLabel) {
    if (!selectEl) return;
    selectEl.textContent = "";

    if (allLabel) {
      const allOpt = document.createElement("option");
      allOpt.value = "";
      allOpt.textContent = allLabel;
      selectEl.appendChild(allOpt);
    }

    values.forEach(function (val) {
      const opt = document.createElement("option");
      opt.value = val;
      opt.textContent = val;
      selectEl.appendChild(opt);
    });
  }

  /**
   * Filter items by date, source, and domain simultaneously.
   */
  function applyFilters(items, criteria) {
    const selectedDate = criteria.date || "";
    const selectedSource = criteria.source || "";
    const selectedDomain = criteria.domain || "";

    return items.filter(function (item) {
      if (selectedDate && item.date !== selectedDate) return false;
      if (selectedSource && item.source !== selectedSource) return false;
      if (selectedDomain && item.domain !== selectedDomain) return false;
      return true;
    });
  }

  global.NewsFilters = {
    populateSelect: populateSelect,
    applyFilters: applyFilters,
  };
})(window);
