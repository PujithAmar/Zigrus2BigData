/**
 * Analytics query templates.
 *
 * These HQL strings are the single source of truth for the analytics the
 * dashboard shows. They execute verbatim against:
 *   - the local in-process HQL engine (tests, dev server)
 *   - a real Hive cluster (Docker deployment)
 */

export interface TopCuisineQuery {
  hql: string;
}

/** KPI overview: totals and averages across the dataset. */
export const OVERVIEW_HQL = `
  SELECT
    COUNT(*) AS total_restaurants,
    ROUND(AVG(rating), 2) AS avg_rating,
    SUM(num_ratings) AS total_ratings,
    ROUND(AVG(avg_cost_for_two), 0) AS avg_cost_for_two
  FROM restaurants
`;

/** Top cuisines by restaurant count. */
export const TOP_CUISINES_HQL = `
  SELECT cuisine, restaurant_count, ROUND(avg_rating, 2) AS avg_rating
  FROM cuisine_stats
  ORDER BY restaurant_count DESC
  LIMIT 10
`;

/** Cuisines ranked by average rating (min 5 restaurants to avoid noise). */
export const BEST_CUISINES_HQL = `
  SELECT cuisine, ROUND(avg_rating, 2) AS avg_rating, restaurant_count
  FROM cuisine_stats
  WHERE restaurant_count >= 5
  ORDER BY avg_rating DESC
  LIMIT 10
`;

/** Restaurant count per area. */
export const AREA_COUNTS_HQL = `
  SELECT area, COUNT(*) AS restaurant_count,
         ROUND(AVG(rating), 2) AS avg_rating
  FROM restaurants
  GROUP BY area
  ORDER BY restaurant_count DESC
  LIMIT 15
`;

/** Restaurant count and average rating per restaurant type. */
export const TYPE_STATS_HQL = `
  SELECT restaurant_type, COUNT(*) AS restaurant_count,
         ROUND(AVG(rating), 2) AS avg_rating,
         ROUND(AVG(avg_cost_for_two), 0) AS avg_cost_for_two
  FROM restaurants
  GROUP BY restaurant_type
  ORDER BY restaurant_count DESC
  LIMIT 15
`;

/** Rating distribution: restaurants in rating bands. */
export const RATING_BANDS_HQL = `
  SELECT
    CASE
      WHEN rating < 2 THEN 'Under 2.0'
      WHEN rating < 3 THEN '2.0 - 2.9'
      WHEN rating < 3.5 THEN '3.0 - 3.4'
      WHEN rating < 4 THEN '3.5 - 3.9'
      ELSE '4.0 and above'
    END AS rating_band,
    COUNT(*) AS restaurant_count
  FROM restaurants
  GROUP BY
    CASE
      WHEN rating < 2 THEN 'Under 2.0'
      WHEN rating < 3 THEN '2.0 - 2.9'
      WHEN rating < 3.5 THEN '3.0 - 3.4'
      WHEN rating < 4 THEN '3.5 - 3.9'
      ELSE '4.0 and above'
    END
  ORDER BY rating_band
`;

/** Cost distribution: restaurants in cost bands (INR per two people). */
export const COST_BANDS_HQL = `
  SELECT
    CASE
      WHEN avg_cost_for_two <= 500 THEN 'Under 500'
      WHEN avg_cost_for_two <= 1000 THEN '500 - 1000'
      WHEN avg_cost_for_two <= 2000 THEN '1000 - 2000'
      ELSE 'Over 2000'
    END AS cost_band,
    COUNT(*) AS restaurant_count,
    ROUND(AVG(rating), 2) AS avg_rating
  FROM restaurants
  GROUP BY
    CASE
      WHEN avg_cost_for_two <= 500 THEN 'Under 500'
      WHEN avg_cost_for_two <= 1000 THEN '500 - 1000'
      WHEN avg_cost_for_two <= 2000 THEN '1000 - 2000'
      ELSE 'Over 2000'
    END
  ORDER BY cost_band
`;

/** Online ordering vs table booking adoption. */
export const ORDER_MODE_HQL = `
  SELECT online_order, table_booking, COUNT(*) AS restaurant_count
  FROM restaurants
  GROUP BY online_order, table_booking
  ORDER BY online_order, table_booking
`;

/** Top-rated restaurants with enough ratings to be meaningful. */
export const TOP_RESTAURANTS_HQL = `
  SELECT restaurant_name, area, restaurant_type, rating, num_ratings, avg_cost_for_two
  FROM restaurants
  WHERE num_ratings >= 10
  ORDER BY rating DESC, num_ratings DESC
  LIMIT 10
`;

/** Full table listing for the data view. */
export const RESTAURANT_LIST_HQL = `
  SELECT id, restaurant_name, area, restaurant_type, cuisines,
         rating, num_ratings, avg_cost_for_two, online_order, table_booking
  FROM restaurants
  ORDER BY rating DESC, num_ratings DESC
  LIMIT 100
`;

/** Cuisine popularity vs price scatter data. */
export const CUISINE_SCATTER_HQL = `
  SELECT cuisine, restaurant_count, avg_rating, avg_cost_for_two
  FROM cuisine_stats
  ORDER BY restaurant_count DESC
  LIMIT 20
`;

/** Query templates exposed to the dashboard's query console. */
export const QUERY_TEMPLATES = [
  { label: 'Overview', hql: OVERVIEW_HQL },
  { label: 'Top cuisines', hql: TOP_CUISINES_HQL },
  { label: 'Best rated cuisines', hql: BEST_CUISINES_HQL },
  { label: 'Area counts', hql: AREA_COUNTS_HQL },
  { label: 'Restaurant types', hql: TYPE_STATS_HQL },
  { label: 'Rating bands', hql: RATING_BANDS_HQL },
  { label: 'Cost bands', hql: COST_BANDS_HQL },
  { label: 'Order modes', hql: ORDER_MODE_HQL },
  { label: 'Top restaurants', hql: TOP_RESTAURANTS_HQL },
] as const;
