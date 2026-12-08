/**
 * CUPISSA | Catálogo / filtros encadenados y buscador inteligente
 * Interfaz jerárquica; los enlaces directos pueden filtrar independientemente.
 */

function cupissaFilterValues(product, plural, singular) {
    const source = Array.isArray(product?.[plural]) && product[plural].length
        ? product[plural]
        : [product?.[singular]];
    return source
        .map(value => String(value ?? '').trim().toUpperCase())
        .filter(Boolean);
}

function cupissaProductsForActiveSeason() {
    return rawProducts.filter(product => {
        const worldMatch = activeMundo === 'TODOS' || window.cupissaFilterRouteMatches(cupissaFilterValues(product, 'mundos', 'mundo'), activeMundo);
        const seasonMatch = activeTemporada === 'TODAS' || window.cupissaFilterRouteMatches(cupissaFilterValues(product, 'temporadas', 'temporada'), activeTemporada);
        return worldMatch && seasonMatch;
    });
}

function cupissaBuildFilterButton(container, label, id, active, callback, baseClass, activeClass) {
    const button = document.createElement('a');
    const kind = id.startsWith('btn-mundo-') ? 'mundo' : id.startsWith('btn-subcat-') ? 'subcategoria' : id.startsWith('btn-cat-') ? 'categoria' : 'temporada';
    const all = /^(btn-mundo-todos-\d+|btn-(cat|subcat|temp)-todas)$/.test(id);
    button.href = window.cupissaFilterHref(kind, all ? (kind === 'mundo' ? 'TODOS' : 'TODAS') : label);
    if (active) button.setAttribute('aria-current', 'page');
    button.id = id;
    button.className = active ? activeClass : baseClass;
    button.textContent = label;
    button.onclick = event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault();
        callback();
    };
    container.appendChild(button);
    return button;
}

function renderFilters() {
    const worldContainer = document.getElementById('mundos-container');
    const mobileWorldContainer = document.getElementById('mobile-mundos-container');
    const seasonContainer = document.getElementById('temporadas-container');
    const categoryContainer = document.getElementById('categorias-container');
    const subcategoryContainer = document.getElementById('subcategorias-container');
    const categorySection = document.getElementById('category-filter-section');
    const subcategorySection = document.getElementById('subcategory-filter-section');
    if (!worldContainer || !seasonContainer || !categoryContainer || !subcategoryContainer) return;

    const baseWorld = 'px-2.5 py-1 sm:px-4 sm:py-2 rounded-lg sm:rounded-xl text-[10px] sm:text-xs font-bold uppercase tracking-wider text-slate-600 bg-slate-100 hover:bg-slate-200 transition-all shrink-0';
    const activeWorld = 'px-2.5 py-1 sm:px-4 sm:py-2 rounded-lg sm:rounded-xl text-[10px] sm:text-xs font-black uppercase tracking-wider transition-all bg-pink-600 text-white shrink-0 shadow-sm';
    const base = 'px-2 py-1 sm:px-3 sm:py-1.5 rounded-md sm:rounded-lg font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 transition-all shrink-0';
    const active = 'px-2 py-1 sm:px-3 sm:py-1.5 rounded-md sm:rounded-lg font-black text-white bg-pink-600 shadow-sm transition-all shrink-0';
    const filterProducts = window.cupissaFilterTaxonomy();
    const worlds = new Set();
    filterProducts.forEach(product => cupissaFilterValues(product, 'mundos', 'mundo').forEach(value => worlds.add(value)));

    // Los mundos se muestran arriba en escritorio y también dentro del panel móvil.
    [worldContainer, mobileWorldContainer].filter(Boolean).forEach((container, index) => {
        container.innerHTML = '';
        cupissaBuildFilterButton(container, 'Todos los mundos', `btn-mundo-todos-${index}`, activeMundo === 'TODOS', () => filterByMundo('TODOS'), baseWorld, activeWorld);
        [...worlds].sort((a,b) => a.localeCompare(b,'es')).forEach(world =>
            cupissaBuildFilterButton(container, world, `btn-mundo-${index}-${world}`, activeMundo === world, () => filterByMundo(world), baseWorld, activeWorld));
    });

    // La interfaz exige un mundo para mostrar categorías, y una categoría
    // para mostrar subcategorías. Los enlaces directos no dependen de esta UI.
    const worldProducts = activeMundo === 'TODOS' ? [] : filterProducts.filter(product =>
        window.cupissaFilterRouteMatches(cupissaFilterValues(product, 'mundos', 'mundo'), activeMundo));
    const categories = new Set();
    worldProducts.forEach(product => cupissaFilterValues(product, 'categorias', 'categoria').forEach(value => categories.add(value)));
    if (categorySection) categorySection.hidden = activeMundo === 'TODOS' || categories.size === 0;
    const categoryTitle = document.getElementById('category-filter-title');
    if (categoryTitle) categoryTitle.textContent = `Categorías de ${activeMundo}`;
    categoryContainer.innerHTML = '';
    cupissaBuildFilterButton(categoryContainer, 'Todas las categorías', 'btn-cat-todas', activeCategoria === 'TODAS', () => filterByCategoria('TODAS'), base, active);
    [...categories].sort((a,b) => a.localeCompare(b,'es')).forEach(category =>
        cupissaBuildFilterButton(categoryContainer, category, `btn-cat-${category}`, activeCategoria === category, () => filterByCategoria(category), base, active));
    const selectedCategoryProducts = activeCategoria === 'TODAS' ? [] : worldProducts.filter(product =>
        window.cupissaFilterRouteMatches(cupissaFilterValues(product, 'categorias', 'categoria'), activeCategoria));
    const subcategories = new Set();
    selectedCategoryProducts.forEach(product => cupissaFilterValues(product, 'subcategorias', 'subcategoria').forEach(value => subcategories.add(value)));
    if (subcategorySection) subcategorySection.hidden = activeMundo === 'TODOS' || activeCategoria === 'TODAS' || subcategories.size === 0;
    const subcategoryTitle = document.getElementById('subcategory-filter-title');
    if (subcategoryTitle) subcategoryTitle.textContent = `Subcategorías de ${activeCategoria}`;
    // Solo si se abrió un enlace independiente, indicar el filtro que no cabe
    // en la jerarquía visual. No mostrar opciones de selección fuera de ella.
    const direct = document.getElementById('direct-filter-summary');
    if (direct) {
        const labels = [];
        if (activeMundo === 'TODOS' && activeCategoria !== 'TODAS') labels.push(activeCategoria);
        if ((activeMundo === 'TODOS' || activeCategoria === 'TODAS') && activeSubcategoria !== 'TODAS') labels.push(activeSubcategoria);
        direct.hidden = !labels.length;
        const label = document.getElementById('direct-filter-label');
        if (label) label.textContent = labels.join(' · ');
    }
    subcategoryContainer.innerHTML = '';
    cupissaBuildFilterButton(subcategoryContainer, 'Todas las subcategorías', 'btn-subcat-todas', activeSubcategoria === 'TODAS', () => filterBySubcategoria('TODAS'), base, active);
    [...subcategories].sort((a,b) => a.localeCompare(b,'es')).forEach(subcategory =>
        cupissaBuildFilterButton(subcategoryContainer, subcategory, `btn-subcat-${subcategory}`, activeSubcategoria === subcategory, () => filterBySubcategoria(subcategory), base, active));

    // Temporadas quedan como filtro independiente, al final del panel.
    const seasons = new Set();
    filterProducts.forEach(product => cupissaFilterValues(product, 'temporadas', 'temporada').forEach(value => seasons.add(value)));
    seasonContainer.innerHTML = '';
    cupissaBuildFilterButton(seasonContainer, 'Todas', 'btn-temp-todas', activeTemporada === 'TODAS', () => filterByTemporada('TODAS'), base, active);
    [...seasons].sort((a,b) => a.localeCompare(b,'es')).forEach(season =>
        cupissaBuildFilterButton(seasonContainer, season, `btn-temp-${season}`, activeTemporada === season, () => filterByTemporada(season), base, active));
}

function cupissaScrollCatalogToTop() {
    requestAnimationFrame(() => {
        const catalog = document.getElementById('catalog-main');
        if (!catalog) return;
        const header = document.querySelector('header');
        const headerHeight = header && getComputedStyle(header).position === 'sticky' ? header.getBoundingClientRect().height : 0;
        const top = Math.max(0, window.scrollY + catalog.getBoundingClientRect().top - headerHeight - 8);
        window.scrollTo({ top, behavior: 'instant' });
    });
}

function cupissaClearDirectFilters() {
    if (activeMundo === 'TODOS') activeCategoria = 'TODAS';
    if (activeMundo === 'TODOS' || activeCategoria === 'TODAS') activeSubcategoria = 'TODAS';
    window.cupissaFilterRouteCommit();
    renderFilters();
    displayLimit = CUPISSA_PRODUCT_BATCH_SIZE;
    applyFiltersAndSearch();
    window.cupissaPrioritizeActiveCatalog?.();
}

function filterByMundo(mundo) {
    activeMundo = mundo;
    activeCategoria = 'TODAS';
    activeSubcategoria = 'TODAS';
    cupissaSetCatalogView('home');
    setMobileNavSection('home');
    window.cupissaFilterRouteCommit();
    renderFilters();
    displayLimit = CUPISSA_PRODUCT_BATCH_SIZE;
    applyFiltersAndSearch();
    window.cupissaPrioritizeActiveCatalog?.();
    cupissaScrollCatalogToTop();
}

function filterByTemporada(temp) {
    activeTemporada = temp;
    displayLimit = CUPISSA_PRODUCT_BATCH_SIZE;
    cupissaSetCatalogView('home');
    setMobileNavSection('home');
    window.cupissaFilterRouteCommit();
    renderFilters();
    applyFiltersAndSearch();
    window.cupissaPrioritizeActiveCatalog?.();
    cupissaScrollCatalogToTop();
}

function filterByCategoria(cat) {
    if (activeMundo === 'TODOS') return;
    activeCategoria = cat;
    activeSubcategoria = 'TODAS';
    cupissaSetCatalogView('home');
    setMobileNavSection('home');
    window.cupissaFilterRouteCommit();
    renderFilters();
    displayLimit = CUPISSA_PRODUCT_BATCH_SIZE;
    applyFiltersAndSearch();
    window.cupissaPrioritizeActiveCatalog?.();
    cupissaScrollCatalogToTop();
}

function filterBySubcategoria(subcat) {
    if (activeMundo === 'TODOS' || activeCategoria === 'TODAS') return;
    activeSubcategoria = subcat;
    displayLimit = CUPISSA_PRODUCT_BATCH_SIZE;
    cupissaSetCatalogView('home');
    setMobileNavSection('home');
    window.cupissaFilterRouteCommit();
    renderFilters();
    applyFiltersAndSearch();
    window.cupissaPrioritizeActiveCatalog?.();
    cupissaScrollCatalogToTop();
}

        function handleSmartSearch() {
            displayLimit = CUPISSA_PRODUCT_BATCH_SIZE;
            if (window.cupissaSearchTimer) window.clearTimeout(window.cupissaSearchTimer);
            window.cupissaSearchTimer = window.setTimeout(() => {
                window.cupissaFilterRouteCommit("replace");
                applyFiltersAndSearch();
                window.cupissaPrioritizeActiveCatalog?.();
                // Al buscar, presentar inmediatamente el inicio de los resultados.
                // No quitar el foco del campo ni alterar filtros, productos o paginación.
                cupissaScrollCatalogToTop();
            }, 90);
        }

        // BUSCADOR INTELIGENTE: tolera tildes, plurales, errores de escritura
        // y ordena todos los productos desde el más parecido hasta el menos parecido.
        function normalizeSearchText(value) {
            return String(value || '')
                .toLocaleLowerCase('es-CO')
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '')
                .replace(/ñ/g, 'n')
                .replace(/[^a-z0-9]+/g, ' ')
                .trim();
        }

        // Normalizar el vocabulario para que plural, singular y denominaciones
        // comerciales equivalentes coincidan sin perder el significado buscado.
        const CUPISSA_SEARCH_STOP_WORDS = new Set(['de','del','la','las','el','los','un','una','para','por','con','y','en','a','al']);
        function canonicalSearchWord(word) {
            const normalized = normalizeSearchText(word);
            if (/^naviden[oa]s?$/.test(normalized) || normalized === 'navidad' || normalized === 'christmas') return 'navidad';
            if (/^tutus?$/.test(normalized)) return 'tutu';
            if (/^conjuntos?$/.test(normalized) || /^sets?$/.test(normalized)) return 'conjunto';
            if (normalized.length > 4 && normalized.endsWith('es') && !normalized.endsWith('ces')) return normalized.slice(0, -2);
            if (normalized.length > 4 && normalized.endsWith('s') && !normalized.endsWith('ss')) return normalized.slice(0, -1);
            return normalized;
        }

        function searchTokens(value) {
            return normalizeSearchText(value).split(/\s+/)
                .filter(word => word.length > 1 && !CUPISSA_SEARCH_STOP_WORDS.has(word))
                .map(canonicalSearchWord).filter(Boolean);
        }

        function boundedEditDistance(a, b, maxDistance) {
            if (Math.abs(a.length - b.length) > maxDistance) return maxDistance + 1;
            if (a === b) return 0;
            let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
            for (let i = 1; i <= a.length; i++) {
                const current = [i];
                let rowMinimum = i;
                for (let j = 1; j <= b.length; j++) {
                    const cost = a[i - 1] === b[j - 1] ? 0 : 1;
                    current[j] = Math.min(
                        current[j - 1] + 1,
                        previous[j] + 1,
                        previous[j - 1] + cost
                    );
                    rowMinimum = Math.min(rowMinimum, current[j]);
                }
                if (rowMinimum > maxDistance) return maxDistance + 1;
                previous = current;
            }
            return previous[b.length];
        }

        function tokenSimilarity(queryToken, candidateToken) {
            if (!queryToken || !candidateToken) return 0;
            if (queryToken === candidateToken) return 100;
            if (candidateToken.startsWith(queryToken) || queryToken.startsWith(candidateToken)) return 82;
            if (candidateToken.includes(queryToken) || queryToken.includes(candidateToken)) return 68;

            const longest = Math.max(queryToken.length, candidateToken.length);
            const tolerance = longest >= 10 ? 3 : (longest >= 6 ? 2 : (longest >= 4 ? 1 : 0));
            if (tolerance) {
                const distance = boundedEditDistance(queryToken, candidateToken, tolerance);
                if (distance <= tolerance) return distance === 1 ? 58 : 42;
            }

            // Coincidencia suave por grupos de letras: permite ordenar sugerencias
            // incluso cuando el cliente escribió un nombre bastante distinto.
            const grams = value => {
                const padded = ` ${value} `;
                const set = new Set();
                for (let i = 0; i < padded.length - 2; i++) set.add(padded.slice(i, i + 3));
                return set;
            };
            const a = grams(queryToken);
            const b = grams(candidateToken);
            let common = 0;
            a.forEach(gram => { if (b.has(gram)) common++; });
            const dice = (2 * common) / Math.max(1, a.size + b.size);
            return dice >= 0.18 ? Math.round(dice * 34) : 0;
        }

        const productSearchIndex = new WeakMap();

        function getIndexedProductFields(product) {
            if (productSearchIndex.has(product)) return productSearchIndex.get(product);
            const fields = [
                { value: product.nombre, weight: 1.00 },
                { value: (product.subcategorias || [product.subcategoria]).join(' '), weight: 0.82 },
                { value: (product.categorias || [product.categoria]).join(' '), weight: 0.70 },
                { value: (product.mundos || [product.mundo]).join(' '), weight: 0.55 },
                { value: (product.temporadas || [product.temporada]).join(' '), weight: 0.45 },
                { value: product.descripcion, weight: 0.40 },
                { value: (product.colores || []).map(x => typeof x === 'string' ? x : x?.nombre).join(' '), weight: 0.18 },
                { value: (product.accesorios || []).map(x => typeof x === 'string' ? x : x?.nombre).join(' '), weight: 0.14 }
            ].map(field => ({
                text: normalizeSearchText(field.value),
                words: searchTokens(field.value),
                weight: field.weight
            }));
            productSearchIndex.set(product, fields);
            return fields;
        }

        function calculateProductRelevance(product, query) {
            // Búsqueda exacta por referencia, con prioridad absoluta.
            const reference = String(product.id || '').slice(-4).toLowerCase();
            const requestedRef = String(query || '').trim().toLowerCase().replace(/^ref(?:erencia)?\s*[:#-]?\s*/, '').replace(/^cup\s*[- ]?\s*/, '');
            if (reference && /^[a-z0-9]{4}$/.test(requestedRef) && requestedRef === reference) return 100000;

            const phrase = normalizeSearchText(query);
            const queryWords = [...new Set(searchTokens(query))];
            if (!phrase || !queryWords.length) return 0;
            const fields = getIndexedProductFields(product);
            const name = fields[0];
            const categories = fields.slice(1, 3);
            const matches = queryWords.map(word => {
                let best = 0, nameMatch = 0, categoryMatch = 0;
                for (let fieldIndex = 0; fieldIndex < fields.length; fieldIndex++) {
                    const field = fields[fieldIndex];
                    let quality = 0;
                    for (const candidate of field.words) {
                        quality = Math.max(quality, tokenSimilarity(word, candidate));
                        if (quality === 100) break;
                    }
                    // Nunca confundir una coincidencia vaga de una palabra con
                    // una coincidencia completa de la intención del cliente.
                    const weighted = quality * field.weight;
                    best = Math.max(best, weighted);
                    if (fieldIndex === 0) nameMatch = quality;
                    if (fieldIndex === 1 || fieldIndex === 2) categoryMatch = Math.max(categoryMatch, quality);
                }
                return { best, nameMatch, categoryMatch };
            });

            // La cobertura de TODOS los conceptos gobierna el orden. Una ficha
            // "conjunto con tutú navideño" siempre supera una ficha "tutú"
            // aunque esta última repita la misma palabra muchas veces.
            const reliable = matches.filter(match => match.best >= 35).length;
            const strong = matches.filter(match => match.best >= 55).length;
            const full = strong === queryWords.length;
            const mean = matches.reduce((sum, match) => sum + match.best, 0) / queryWords.length;
            const weakest = Math.min(...matches.map(match => match.best));
            let score = (full ? 12000 : 0)
                + reliable * 1600 + strong * 650
                + (reliable / queryWords.length) * 2000
                + mean * 6 + weakest * 3;

            // La primera palabra suele ser el tipo de artículo solicitado:
            // "conjuntos con tutús" no debe priorizar solo tutús sueltos.
            const head = matches[0];
            if (head.nameMatch >= 65) score += 1400;
            else if (head.categoryMatch >= 65) score += 850;
            if (name.text === phrase) score += 1700;
            else if (name.text.startsWith(phrase)) score += 1100;
            else if (name.text.includes(phrase)) score += 800;

            const nameCoverage = matches.filter(match => match.nameMatch >= 65).length;
            score += nameCoverage * 280;
            if (nameCoverage === queryWords.length) score += 1250;
            // Contigüidad semántica después de eliminar preposiciones; tolera
            // "conjunto de tutú de navidad" y "conjuntos con tutús navideños".
            const nameTokens = name.words;
            let previousIndex = -1;
            const ordered = queryWords.every(word => {
                const at = nameTokens.findIndex((candidate, i) => i > previousIndex && tokenSimilarity(word, candidate) >= 65);
                if (at < 0) return false;
                previousIndex = at;
                return true;
            });
            if (ordered && nameCoverage === queryWords.length) score += 100;
            return Math.round(score);
        }

        // La mezcla de cada filtro depende del NOMBRE, no de su taxonomía.
        // Mantener las tarjetas que ya están dibujadas y mezclar únicamente
        // las nuevas evita saltos en el scroll al descargar más bloques.
        let cupissaNameMixKey = '';
        let cupissaNameMixRows = [];
        function mixFilteredProductsByName(rows) {
            const key = JSON.stringify([activeMundo, activeTemporada,
                activeCategoria, activeSubcategoria]);
            if (key !== cupissaNameMixKey) {
                cupissaNameMixKey = key;
                cupissaNameMixRows = spreadCatalogDiversity(rows);
                return cupissaNameMixRows;
            }
            const allowed = new Set(rows.map(product => String(product.id)));
            const retained = cupissaNameMixRows.filter(product => allowed.has(String(product.id)));
            const known = new Set(retained.map(product => String(product.id)));
            const additions = rows.filter(product => !known.has(String(product.id)));
            cupissaNameMixRows = retained.concat(spreadCatalogDiversity(additions, retained));
            return cupissaNameMixRows;
        }
        window.resetCupissaNameMix = () => {
            cupissaNameMixKey = '';
            cupissaNameMixRows = [];
        };

        function applyFiltersAndSearch() {
            const searchElement = document.getElementById('smart-search-input');
            const query = (searchElement?.value || '').trim();
            if (!query && typeof window.flushCupissaNewCatalogProducts === 'function') {
                // Cargar publicaciones recibidas mientras el usuario buscaba.
                // Evitar recursión: la cola se vacía antes de aplicar filtros.
                window.flushCupissaNewCatalogProducts();
            }

            const results = rawProducts.filter(p => {
                const valuesFor = (plural, singular) => (Array.isArray(p[plural]) && p[plural].length ? p[plural] : [p[singular]])
                    .map(value => String(value || '').toUpperCase().trim()).filter(Boolean);
                const targetMundo = activeMundo.toString().toUpperCase().trim();
                const targetTemp = activeTemporada.toString().toUpperCase().trim();
                const targetCat = activeCategoria.toString().toUpperCase().trim();
                const targetSubcat = activeSubcategoria.toString().toUpperCase().trim();
                const matchMundo = activeMundo === 'TODOS' || window.cupissaFilterRouteMatches(valuesFor('mundos', 'mundo'), targetMundo);
                const matchTemp = activeTemporada === 'TODAS' || window.cupissaFilterRouteMatches(valuesFor('temporadas', 'temporada'), targetTemp);
                const matchCat = activeCategoria === 'TODAS' || window.cupissaFilterRouteMatches(valuesFor('categorias', 'categoria'), targetCat);
                const matchSubcat = activeSubcategoria === 'TODAS' || window.cupissaFilterRouteMatches(valuesFor('subcategorias', 'subcategoria'), targetSubcat);
                return matchMundo && matchTemp && matchCat && matchSubcat;
            });

            if (query) {
                const scored = results.map((product, index) => ({
                    product,
                    score: calculateProductRelevance(product, query),
                    originalIndex: index
                }));
                scored.sort((a, b) => b.score - a.score || a.originalIndex - b.originalIndex);

                // Las coincidencias claras quedan primero; el resto también se ordena
                // por cercanía para que nunca se pierdan productos por un error de escritura.
                currentMatches = scored.filter(item => item.score >= 38).map(item => item.product);
                currentNonMatches = scored.filter(item => item.score < 38).map(item => item.product);
                filteredProducts = [...currentMatches, ...currentNonMatches];
            } else {
                const mixed = mixFilteredProductsByName(results);
                currentMatches = mixed;
                currentNonMatches = [];
                const onHome = activeMundo === 'TODOS' && activeTemporada === 'TODAS'
                    && activeCategoria === 'TODAS' && activeSubcategoria === 'TODAS';
                filteredProducts = onHome && typeof window.cupissaMixHistoryRecommendations === 'function'
                    ? window.cupissaMixHistoryRecommendations(mixed)
                    : mixed;
            }

            renderProductsGrid();
        }
